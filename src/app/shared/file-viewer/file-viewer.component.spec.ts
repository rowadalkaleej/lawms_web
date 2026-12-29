import { TestBed } from '@angular/core/testing';
import { FileViewerComponent, ViewerFile, typedBlob } from './file-viewer.component';

const html = (type: string) => new Blob(['<script>alert(1)</script>'], { type });

describe('FileViewerComponent', () => {
  let made: string[];
  let revoked: string[];

  beforeEach(() => {
    made = [];
    revoked = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { made.push(`blob:test/${made.length + 1}`); return made.at(-1)!; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void revoked.push(u));
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('types the blob from the checked kind, never from the response', () => {
    expect(typedBlob({ kind: 'pdf', blob: html('text/html') }).type).toBe('application/pdf');
    expect(typedBlob({ kind: 'image', blob: html('text/html') }).type).toBe('application/octet-stream');
    expect(typedBlob({ kind: 'image', blob: html('image/png') }).type).toBe('image/png');
  });

  it('shows a PDF in a frame and a picture as an image, and revokes each URL', async () => {
    const fixture = TestBed.createComponent(FileViewerComponent);
    const el = fixture.nativeElement as HTMLElement;
    const show = async (file: ViewerFile | null) => { fixture.componentRef.setInput('file', file); await fixture.whenStable(); };
    await show(null);
    expect(el.querySelector('figure')).toBeNull();

    await show({ name: 'lease.pdf', kind: 'pdf', blob: html('text/html') });
    expect(el.querySelector('iframe')?.getAttribute('src')).toBe('blob:test/1');
    expect(el.querySelector('iframe')?.title).toBe('lease.pdf');

    await show({ name: 'scan.png', kind: 'image', blob: html('image/png') });
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.querySelector('img')?.alt).toBe('scan.png');
    expect(revoked).toEqual(['blob:test/1']);

    await show(null);
    expect(el.querySelector('figure')).toBeNull();
    fixture.destroy();
    expect(revoked).toEqual(made);
  });
});
