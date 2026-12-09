import type { WebSource } from '@cherrytree/shared';

import ExternalLink from './ExternalLink.tsx';
import { isWebUrl } from '../../utils/webUrl.ts';

/** The web pages an answer relied on, shown as links (required for web search output). */
function SourceLinks({ sources }: { sources: readonly WebSource[] }) {
  const links = sources.filter((source) => isWebUrl(source.url));
  if (links.length === 0) return null;
  return (
    <ul aria-label="Sources" className="mt-3 flex flex-col gap-1 text-sm">
      {links.map((source, i) => (
        <li key={i}>
          <ExternalLink href={source.url}>
            {source.title || new URL(source.url).hostname}
          </ExternalLink>
        </li>
      ))}
    </ul>
  );
}

export default SourceLinks;
