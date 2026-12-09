import type { CSSProperties } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';

import ExternalLink from './ExternalLink.tsx';

const PLUGINS = [remarkBreaks];

const base: Components = {
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-[1.2em]">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 pl-[1.2em]">{children}</ol>,
  a: ({ href, children }) => <ExternalLink href={href}>{children}</ExternalLink>,
};
const asHeading = {
  h1: { ...base, p: ({ children }) => <h1>{children}</h1> },
  h2: { ...base, p: ({ children }) => <h2>{children}</h2> },
} satisfies Record<string, Components>;

interface AdvisorTextProps {
  text: string;
  /** A question: its paragraphs are headings at this level, its lists under them. */
  heading?: keyof typeof asHeading;
  className?: string;
  style?: CSSProperties;
}

/** Text the Advisor wrote: paragraphs, bulleted and numbered lists, and links (prompts/advisor.md). */
function AdvisorText({ text, heading, className = '', style }: AdvisorTextProps) {
  return (
    <div className={`space-y-2 ${className}`} style={style}>
      <Markdown remarkPlugins={PLUGINS} components={heading ? asHeading[heading] : base}>
        {text}
      </Markdown>
    </div>
  );
}

export default AdvisorText;
