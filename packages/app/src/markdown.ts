// Notes are written in Markdown and shown formatted: headings, lists,
// task lists whose boxes tick off in place, quotes, code, rules, and bold,
// italic, struck-through and code text with links. Everything else shows as
// typed.

// A list item: how far it is indented, its marker ('-' or a number like
// '1.'), whether it is a task and done, and the line it is on.
type Item = {
  level: number;
  marker: string;
  task?: { done: boolean };
  text: string;
  line: number;
};
export type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'rule' }
  | { kind: 'code'; text: string }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'list'; ordered: boolean; items: Item[] }
  | { kind: 'paragraph'; lines: string[] };

const fence = /^\s*```/;
const heading = /^(#{1,6})\s+(.*)$/;
const rule = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const quote = /^\s*>\s?(.*)$/;
export const listLine =
  /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(?:\[([ xX])\](?:[ \t]+|$))?(.*)$/;
const ordered = (marker: string) => /\d/.test(marker);
const startsBlock = (line: string) =>
  fence.test(line) ||
  heading.test(line) ||
  rule.test(line) ||
  quote.test(line) ||
  listLine.test(line);
// A tab counts as two spaces of indent.
const indent = (space: string) =>
  Math.floor(space.replace(/\t/g, '  ').length / 2);

export function parseBlocks(text: string): Block[] {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (fence.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !fence.test(lines[i])) code.push(lines[i++]);
      i++;
      blocks.push({ kind: 'code', text: code.join('\n') });
    } else if (!line.trim()) i++;
    else if (heading.test(line)) {
      const [, hashes, rest] = heading.exec(line)!;
      blocks.push({ kind: 'heading', level: hashes.length, text: rest });
      i++;
    } else if (rule.test(line)) {
      blocks.push({ kind: 'rule' });
      i++;
    } else if (quote.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && quote.test(lines[i]))
        quoted.push(quote.exec(lines[i++])![1]);
      blocks.push({ kind: 'quote', lines: quoted });
    } else if (listLine.test(line)) {
      const first = ordered(listLine.exec(line)![2]);
      const items: Item[] = [];
      while (i < lines.length) {
        const m = listLine.exec(lines[i]);
        if (!m || rule.test(lines[i]) || ordered(m[2]) !== first) break;
        items.push({
          level: indent(m[1]),
          marker: m[2],
          task: m[3] === undefined ? undefined : { done: m[3] !== ' ' },
          text: m[4],
          line: i++,
        });
      }
      blocks.push({ kind: 'list', ordered: first, items });
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && !startsBlock(lines[i]))
        para.push(lines[i++]);
      blocks.push({ kind: 'paragraph', lines: para });
    }
  }
  return blocks;
}
// The notes with the task on `line` ticked, or unticked.
export function toggleTask(text: string, line: number) {
  const lines = text.split('\n');
  lines[line] = lines[line].replace(
    /^([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)\[([ xX])\]/,
    (_, lead: string, mark: string) => `${lead}[${mark === ' ' ? 'x' : ' '}]`,
  );
  return lines.join('\n');
}

// Typing Enter at the end of a list item starts the next one, numbered on
// and unticked; on an empty item, it ends the list. Returns the text to put
// in place of the item's line up to the caret, or undefined to type Enter.
export function continueList(lineBefore: string) {
  const m = listLine.exec(lineBefore);
  if (!m) return undefined;
  const [, space, marker, box, text] = m;
  if (!text.trim()) return { replace: true, text: '' };
  const next = ordered(marker)
    ? `${Number(marker.slice(0, -1)) + 1}${marker.slice(-1)}`
    : marker;
  return {
    replace: false,
    text: `\n${space}${next} ${box === undefined ? '' : '[ ] '}`,
  };
}
