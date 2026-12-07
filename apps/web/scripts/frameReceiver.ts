/**
 * Saves a browser screencast's frames for checking an animation frame by frame (CLAUDE.md →
 * Checking animations). Code run by the Playwright MCP can't write files, so it POSTs each frame
 * here: `POST /<run>/<name>.jpg` with the JPEG as the body is saved under .playwright-mcp/frames/
 * (git-ignored). Listens on 127.0.0.1 only.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8765;
const ROOT = resolve(fileURLToPath(import.meta.url), '../../../../.playwright-mcp/frames');

createServer((request, response) => {
  const target = resolve(ROOT, `.${new URL(request.url ?? '/', 'http://localhost').pathname}`);
  if (request.method !== 'POST' || !target.startsWith(ROOT + sep) || !target.endsWith('.jpg')) {
    response.writeHead(400).end();
    return;
  }
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    mkdir(dirname(target), { recursive: true })
      .then(() => writeFile(target, Buffer.concat(chunks)))
      .then(
        () => response.writeHead(204).end(),
        () => response.writeHead(500).end(),
      );
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Saving frames under ${ROOT} (http://127.0.0.1:${PORT}/<run>/<name>.jpg)`);
});
