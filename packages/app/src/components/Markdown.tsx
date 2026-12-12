import { Fragment, type ReactNode } from 'react';
import { parseBlocks } from '../markdown';

// Notes formatted from their Markdown. It builds elements rather than HTML,
// so notes can't inject markup.

const safeUrl = (url: string) => /^(https?:\/\/|mailto:)/i.test(url);
// Code, links, bare web addresses, bold, struck-through and italic text.
const inlinePattern =
  /(`+)([^`]+?)\1|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,:;"'!?\]])|\*\*(?=\S)(.+?)\*\*|__(?=\S)(.+?)__|~~(?=\S)(.+?)~~|\*(?=[^\s*])([^*]+?)\*|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]+?)_(?![\p{L}\p{N}_])/gu;
function Link({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      // Following a link leaves the notes as they are.
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </a>
  );
}
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(inlinePattern)) {
    const start = m.index;
    if (start > at) out.push(text.slice(at, start));
    const [
      whole,
      ,
      code,
      linkText,
      linkUrl,
      bare,
      bold,
      bold2,
      strike,
      italic,
      italic2,
    ] = m;
    const key = start;
    if (code !== undefined) out.push(<code key={key}>{code}</code>);
    else if (linkText !== undefined)
      out.push(
        safeUrl(linkUrl) ? (
          <Link key={key} url={linkUrl}>
            {inline(linkText)}
          </Link>
        ) : (
          whole
        ),
      );
    else if (bare !== undefined)
      out.push(
        <Link key={key} url={bare}>
          {bare}
        </Link>,
      );
    else if ((bold ?? bold2) !== undefined)
      out.push(<strong key={key}>{inline(bold ?? bold2)}</strong>);
    else if (strike !== undefined) out.push(<s key={key}>{inline(strike)}</s>);
    else out.push(<em key={key}>{inline(italic ?? italic2)}</em>);
    at = start + whole.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
// The lines of a paragraph or quote, keeping their line breaks.
const lines = (rows: string[]) =>
  rows.map((row, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {inline(row)}
    </Fragment>
  ));

export function Markdown({
  text,
  toggle,
}: {
  text: string;
  // Ticks the task on a line, or unticks it.
  toggle?: (line: number) => void;
}) {
  return parseBlocks(text).map((block, i) => {
    switch (block.kind) {
      case 'heading': {
        const Tag = block.level === 1 ? 'h3' : block.level === 2 ? 'h4' : 'h5';
        return (
          <Tag key={i} className="md-heading">
            {inline(block.text)}
          </Tag>
        );
      }
      case 'rule':
        return <hr key={i} />;
      case 'code':
        return (
          <pre key={i}>
            <code>{block.text}</code>
          </pre>
        );
      case 'quote':
        return <blockquote key={i}>{lines(block.lines)}</blockquote>;
      case 'paragraph':
        return <p key={i}>{lines(block.lines)}</p>;
      case 'list': {
        const Tag = block.ordered ? 'ol' : 'ul';
        return (
          <Tag key={i} className="md-list">
            {block.items.map((item) => (
              <li
                key={item.line}
                className={item.task?.done ? 'is-done' : undefined}
                style={{ paddingInlineStart: `${item.level * 18}px` }}
              >
                {item.task ? (
                  <button
                    className="md-check"
                    role="checkbox"
                    aria-checked={item.task.done}
                    aria-label={item.text || 'Task'}
                    disabled={!toggle}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle?.(item.line);
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 12.5l4 4L18 8" />
                    </svg>
                  </button>
                ) : (
                  <span className="md-marker" aria-hidden="true">
                    {block.ordered ? item.marker.replace(')', '.') : '•'}
                  </span>
                )}
                <span className="md-item">{inline(item.text)}</span>
              </li>
            ))}
          </Tag>
        );
      }
    }
  });
}
