/** Toolbar edits for the Markdown editor: wrap the selection or prefix its lines. Pure, so it is unit tested. */
export type MdCommand = 'bold' | 'italic' | 'heading' | 'bullets' | 'numbers' | 'quote' | 'code' | 'link';

export interface MdEdit { text: string; start: number; end: number; }

export function applyMarkdown(cmd: MdCommand, text: string, start: number, end: number, placeholder = ''): MdEdit {
  const sel = text.slice(start, end);
  const wrap = (before: string, after = before): MdEdit => {
    const inner = sel || placeholder;
    const out = text.slice(0, start) + before + inner + after + text.slice(end);
    return { text: out, start: start + before.length, end: start + before.length + inner.length };
  };
  switch (cmd) {
    case 'bold': return wrap('**');
    case 'italic': return wrap('_');
    case 'code': return sel.includes('\n') ? wrap('```\n', '\n```') : wrap('`');
    case 'link': {
      const label = sel || placeholder;
      const out = `${text.slice(0, start)}[${label}](https://)${text.slice(end)}`;
      const urlStart = start + label.length + 3;
      return { text: out, start: urlStart, end: urlStart + 8 };
    }
    default: {
      // Line commands work on whole lines touched by the selection.
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      const nextBreak = text.indexOf('\n', end);
      const lineEnd = nextBreak === -1 ? text.length : nextBreak;
      const lines = text.slice(lineStart, lineEnd).split('\n');
      const prefix = (i: number) => (cmd === 'heading' ? '### ' : cmd === 'bullets' ? '- ' : cmd === 'quote' ? '> ' : `${i + 1}. `);
      const block = lines.map((l, i) => prefix(i) + l).join('\n');
      const out = text.slice(0, lineStart) + block + text.slice(lineEnd);
      return { text: out, start: lineStart, end: lineStart + block.length };
    }
  }
}
