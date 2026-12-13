import type { ReactNode } from 'react';

import { isWebUrl } from '../../utils/webUrl.ts';

/**
 * A link the Advisor gave, opened in a new tab so the interview stays open. Anything but an
 * http(s) URL is shown as plain text.
 */
function ExternalLink({ href, children }: { href: string | undefined; children: ReactNode }) {
  if (!isWebUrl(href)) return <>{children}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent underline underline-offset-2 hover:opacity-80"
    >
      {children}
    </a>
  );
}

export default ExternalLink;
