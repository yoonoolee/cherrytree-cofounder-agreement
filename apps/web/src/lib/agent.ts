/**
 * Client for the agent service (apps/agent; contracts in `@cherrytree/shared` → agentApi.ts).
 *
 * The browser calls the service directly rather than through a Hosting rewrite, which would cut
 * a streamed turn off at 60 seconds. Every request carries the Firebase ID token and a
 * limited-use App Check token, which the service consumes so a captured request cannot be
 * replayed.
 */
import { EventSourceParserStream } from 'eventsource-parser/stream';
import { getLimitedUseToken } from 'firebase/app-check';
import {
  advisorSessionResponseSchema,
  advisorStreamEventSchema,
  agentEditResponseSchema,
  saveDraftResponseSchema,
  startDraftResponseSchema,
  type AdvisorSessionResponse,
  type AdvisorStreamEvent,
  type AdvisorTurnErrorCode,
  type AdvisorTurnRequest,
  type AgentEditRequest,
  type AgentEditResponse,
  type CreateThreadRequest,
  type SaveDraftRequest,
  type StartDraftResponse,
  type ThreadStatusRequest,
} from '@cherrytree/shared';

import { env } from './env.ts';
import { appCheck, auth } from './firebase.ts';
import { SESSION_NOT_READY_MESSAGE } from './functions.ts';

/**
 * - `AdvisorTurnErrorCode`s as the service reports them (`stale` also as HTTP 409, which starting
 *   the draft also answers when the interview has questions left or a draft already started);
 * - `rate_limited`: too many agent runs this hour (`retryAfterSeconds` says for how long);
 * - `unauthenticated`: a token was missing, invalid or already used;
 * - `forbidden`: the caller is not the project's admin.
 */
export type AgentErrorCode =
  AdvisorTurnErrorCode | 'rate_limited' | 'unauthenticated' | 'forbidden';

export class AgentError extends Error {
  constructor(
    readonly code: AgentErrorCode,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(`Agent service error: ${code}`);
    this.name = 'AgentError';
  }
}

/** Events the caller handles; `done` ends the stream, and `error` is thrown as an `AgentError`. */
export type AdvisorRunEvent = Exclude<AdvisorStreamEvent, { type: 'error' }>;

async function authHeaders(): Promise<Record<string, string>> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || !appCheck) throw new Error(SESSION_NOT_READY_MESSAGE);
  const [idToken, { token: appCheckToken }] = await Promise.all([
    user.getIdToken(),
    getLimitedUseToken(appCheck),
  ]);
  return { Authorization: `Bearer ${idToken}`, 'X-Firebase-AppCheck': appCheckToken };
}

function errorFor(response: Response): AgentError {
  switch (response.status) {
    case 401:
      return new AgentError('unauthenticated');
    case 403:
      return new AgentError('forbidden');
    case 409:
      return new AgentError('stale');
    case 429: {
      const seconds = Number(response.headers.get('Retry-After'));
      return new AgentError(
        'rate_limited',
        Number.isFinite(seconds) && seconds > 0 ? seconds : null,
      );
    }
    default:
      return new AgentError('temporary');
  }
}

async function send(
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  const headers = await authHeaders();
  let response: Response;
  try {
    response = await fetch(`${env.agentUrl}${path}`, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new AgentError('temporary');
  }
  if (!response.ok) throw errorFor(response);
  return response;
}

const post = (path: string, body: unknown, signal?: AbortSignal) =>
  send('POST', path, body, signal);

const projectPath = (projectId: string) => `/v1/projects/${encodeURIComponent(projectId)}`;
const advisorPath = (projectId: string) => `${projectPath(projectId)}/advisor`;

/** Starts the project's Advisor (idempotent); the question list exists once it resolves. */
export async function startAdvisorSession(projectId: string): Promise<AdvisorSessionResponse> {
  const response = await post(`${advisorPath(projectId)}/session`, {});
  return advisorSessionResponseSchema.parse(await response.json());
}

/**
 * The service pings an open stream every 15 seconds (FastAPI's SSE keep-alive), so a missed ping
 * plus some slack, with nothing at all arriving, means the connection or the service is gone.
 */
const STREAM_IDLE_MS = 20_000;

/**
 * Runs one Advisor turn, yielding its events in order up to its done event. Aborting
 * `signal` closes the stream, which cancels the run on the server: nothing is saved. A run that
 * goes quiet for `STREAM_IDLE_MS` is aborted the same way and fails as `temporary`.
 */
async function* streamAdvisorRun(
  path: string,
  request: unknown,
  signal?: AbortSignal,
): AsyncGenerator<AdvisorRunEvent> {
  const idle = new AbortController();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const heardFrom = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => idle.abort(), STREAM_IDLE_MS);
  };
  const runSignal = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal;
  heardFrom();
  try {
    const response = await post(path, request, runSignal);
    if (!response.body) throw new AgentError('temporary');

    const reader = response.body
      .pipeThrough(
        new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
          transform(chunk, controller) {
            heardFrom();
            controller.enqueue(chunk);
          },
        }),
      )
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream())
      .getReader();
    try {
      for (;;) {
        let chunk: ReadableStreamReadResult<{ data: string }>;
        try {
          chunk = await reader.read();
        } catch (error) {
          if (signal?.aborted) throw error;
          throw new AgentError('temporary');
        }
        // The service always ends with a done event or `error`; a stream that just stops was cut
        // off.
        if (chunk.done) throw new AgentError('temporary');

        const event = advisorStreamEventSchema.parse(JSON.parse(chunk.value.data));
        if (event.type === 'error') throw new AgentError(event.code);
        yield event;
        if (event.type === 'done') return;
      }
    } finally {
      // Cancelling propagates through the pipes to the body, so an early exit closes the
      // connection.
      await reader.cancel().catch(() => {});
    }
  } catch (error) {
    if (idle.signal.aborted && !signal?.aborted) throw new AgentError('temporary');
    throw error;
  } finally {
    clearTimeout(idleTimer);
  }
}

/** A reply to the question on screen. */
export const streamAdvisorTurn = (
  projectId: string,
  request: AdvisorTurnRequest,
  signal?: AbortSignal,
) => streamAdvisorRun(`${advisorPath(projectId)}/turns`, request, signal);

/**
 * Starts Drafting + Review, which closes the Advisor until the user goes back to it. The job runs in the background; follow
 * `Project.draftStatus` for its progress.
 */
export async function startDraft(projectId: string): Promise<StartDraftResponse> {
  const response = await post(`${projectPath(projectId)}/draft`, {});
  return startDraftResponseSchema.parse(await response.json());
}

/** Goes back to the interview: cancels a draft being written, and keeps a saved one. */
export async function reopenInterview(projectId: string): Promise<void> {
  await post(`${advisorPath(projectId)}/reopen`, {});
}

/** Returns to the saved draft; `stale` if there is none, or a new one is being written. */
export async function reopenDraft(projectId: string): Promise<void> {
  await post(`${projectPath(projectId)}/draft/reopen`, {});
}

/** Dev and local only: ends the interview with the answers given so far. */
export async function skipInterview(projectId: string): Promise<void> {
  await post(`${advisorPath(projectId)}/skip`, {});
}

/** Dev and local only: deletes the interview and draft and opens a fresh interview. */
export async function resetProject(projectId: string): Promise<void> {
  await post(`${projectPath(projectId)}/reset`, {});
}

/** Ad hoc, dev and local only: moves the interview onto the current `interview.json`. */
export async function upgradeInterview(projectId: string): Promise<void> {
  await post(`${advisorPath(projectId)}/upgrade`, {});
}

// ---------------------------------------------------------------------------
// The draft editor
// ---------------------------------------------------------------------------

/** Saves the editor's document; `stale` if the draft changed since `version`. */
export async function saveDraft(projectId: string, request: SaveDraftRequest): Promise<number> {
  const response = await send('PUT', `${projectPath(projectId)}/draft`, request);
  return saveDraftResponseSchema.parse(await response.json()).version;
}

/** The agent's rewrite of the selected text, logged under `edits/`; the editor applies it. */
export async function requestAgentEdit(
  projectId: string,
  request: AgentEditRequest,
): Promise<AgentEditResponse> {
  const response = await post(`${projectPath(projectId)}/draft/edits`, request);
  return agentEditResponseSchema.parse(await response.json());
}

export async function undoAgentEdit(projectId: string, editId: string): Promise<void> {
  await post(`${projectPath(projectId)}/draft/edits/${encodeURIComponent(editId)}/undo`, {});
}

/** Starts a comment thread; resolves once the agent has replied in it. */
export async function createThread(projectId: string, request: CreateThreadRequest): Promise<void> {
  await post(`${projectPath(projectId)}/threads`, request);
}

export async function replyInThread(
  projectId: string,
  threadId: string,
  text: string,
): Promise<void> {
  await post(`${projectPath(projectId)}/threads/${encodeURIComponent(threadId)}/messages`, {
    text,
  });
}

export async function setThreadStatus(
  projectId: string,
  threadId: string,
  status: ThreadStatusRequest['status'],
): Promise<void> {
  await post(`${projectPath(projectId)}/threads/${encodeURIComponent(threadId)}/status`, {
    status,
  });
}
