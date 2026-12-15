import { renderMarkdown } from './preview.dialog';

describe('markdown preview', () => {
  it('renders markdown', async () => {
    const html = await renderMarkdown('# Title\n\n**bold** and [link](https://example.com)');
    expect(html).toContain('<h1');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('href="https://example.com"');
  });

  it('never lets scripts or active content through', async () => {
    const html = await renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))\n\n![i](https://example.com/a.png)');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).toContain('&lt;script&gt;');
  });
});
