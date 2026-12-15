import { applyMarkdown } from './markdown';

describe('applyMarkdown', () => {
  it('wraps the selection in bold and keeps it selected', () => {
    const r = applyMarkdown('bold', 'say hello now', 4, 9);
    expect(r.text).toBe('say **hello** now');
    expect(r.text.slice(r.start, r.end)).toBe('hello');
  });

  it('inserts a placeholder when nothing is selected', () => {
    const r = applyMarkdown('italic', 'ab', 1, 1, 'text');
    expect(r.text).toBe('a_text_b');
    expect(r.text.slice(r.start, r.end)).toBe('text');
  });

  it('prefixes every touched line for lists', () => {
    expect(applyMarkdown('bullets', 'one\ntwo\nthree', 1, 5).text).toBe('- one\n- two\nthree');
    expect(applyMarkdown('numbers', 'a\nb', 0, 3).text).toBe('1. a\n2. b');
  });

  it('selects the url part of a new link', () => {
    const r = applyMarkdown('link', 'see docs', 4, 8);
    expect(r.text).toBe('see [docs](https://)');
    expect(r.text.slice(r.start, r.end)).toBe('https://');
  });

  it('uses a fenced block for multi-line code', () => {
    expect(applyMarkdown('code', 'a\nb', 0, 3).text).toBe('```\na\nb\n```');
  });
});
