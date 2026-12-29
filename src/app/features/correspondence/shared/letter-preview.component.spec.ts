import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CorrespondenceApi } from '../data/correspondence.api';
import { LetterPreviewComponent } from './letter-preview.component';

describe('LetterPreviewComponent', () => {
  const file = (id: string, kind: string, p: object = {}) => ({ id, name: `${id}.${kind}`, kind, removedAt: null, canPreview: true, ...p });
  let items: object[];
  const content = vi.fn(() => of(new Blob(['x'], { type: 'text/html' })));

  beforeEach(() => {
    content.mockClear();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/1');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: CorrespondenceApi, useValue: { attachments: () => of({ items }), content } }] });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows the first PDF or picture that was not removed, and asks for it once', async () => {
    items = [file('a', 'word', { canPreview: false }), file('b', 'pdf', { removedAt: '2026-12-20T09:00:00Z' }), file('c', 'pdf'), file('d', 'image')];
    const fixture = TestBed.createComponent(LetterPreviewComponent);
    fixture.componentRef.setInput('letterId', 'l1');
    const frame = () => fixture.nativeElement.querySelector('[data-testid="letter-preview"] iframe') as HTMLIFrameElement | null;
    await vi.waitFor(() => expect(frame()?.title).toBe('c.pdf'));
    expect(content).toHaveBeenCalledWith('l1', 'c', true);
    fixture.componentRef.setInput('reloadKey', 1);
    await fixture.whenStable();
    expect(content).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when there is none, also after the file was removed', async () => {
    items = [file('c', 'pdf')];
    const fixture = TestBed.createComponent(LetterPreviewComponent);
    fixture.componentRef.setInput('letterId', 'l1');
    await vi.waitFor(() => expect(fixture.nativeElement.querySelector('figure')).not.toBeNull());
    items = [];
    fixture.componentRef.setInput('reloadKey', 1);
    await vi.waitFor(() => expect(fixture.nativeElement.querySelector('figure')).toBeNull());
  });
});
