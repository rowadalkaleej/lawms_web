import { formatBytes, kindTag, preCheck } from './files';

const file = (name: string, size: number) => new File([new Uint8Array(size)], name);

describe('attachment pre-checks', () => {
  const allowed = ['.pdf', '.docx', '.md', '.png'];

  it('accepts allowed types within the size limit, whatever the case', () => {
    expect(preCheck(file('Report.PDF', 10), allowed, 100)).toEqual({ ok: true });
  });

  it('refuses unknown, missing and double extensions by the last one', () => {
    expect(preCheck(file('run.exe', 10), allowed, 100).code).toBe('type');
    expect(preCheck(file('noext', 10), allowed, 100).code).toBe('type');
    expect(preCheck(file('invoice.pdf.exe', 10), allowed, 100).code).toBe('type');
  });

  it('refuses empty and too large files', () => {
    expect(preCheck(file('a.md', 0), allowed, 100).code).toBe('empty');
    expect(preCheck(file('a.md', 101), allowed, 100).code).toBe('size');
  });

  it('shows short tags and sizes', () => {
    expect(kindTag('word', 'x.docx')).toBe('DOC');
    expect(kindTag('image', 'scan.jpeg')).toBe('JPEG');
    expect(formatBytes(1536, 'en')).toContain('1.5');
    expect(formatBytes(0, 'en')).toContain('0');
  });
});
