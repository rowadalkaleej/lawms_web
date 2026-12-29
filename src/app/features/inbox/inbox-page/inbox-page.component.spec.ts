import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { noPhotos, person } from '../../../testing/document-fakes';
import { InboxCountsService } from '../data/inbox-counts.service';
import { InboxApi } from '../data/inbox.api';
import { InboxCounts, InboxRow, RoutingSubject } from '../data/inbox.models';
import { InboxPageComponent } from './inbox-page.component';

const subject = (p: Partial<RoutingSubject> = {}): RoutingSubject =>
  ({
    kind: 'document',
    id: 'd1',
    reference: 'DOC-2026-0001',
    title: 'Leave policy',
    confidentiality: 'internal',
    link: '/documents/DOC-2026-0001',
    ...p,
  }) as RoutingSubject;

const inboxRow = (p: Partial<InboxRow> = {}): InboxRow => ({
  id: 'r1',
  reference: 'RT-2026-00001',
  purpose: 'information',
  status: 'received',
  priority: 'medium',
  subject: subject(),
  direction: 'in',
  otherParty: person('u2'),
  instructionsPreview: null,
  dueDate: null,
  overdue: false,
  requiresAck: false,
  acknowledgedAt: null,
  createdAt: '2026-12-20T09:00:00Z',
  finishedAt: null,
  hasParent: false,
  childCount: 0,
  allowedActions: ['mark_read', 'return', 'open_record'],
  version: 1,
  ...p,
});

describe('InboxPageComponent: the title link of a row', () => {
  const list = vi.fn();
  const get = vi.fn();
  const refresh = vi.fn();
  let changed$: Subject<void>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let fixture: ComponentFixture<InboxPageComponent>;

  const follow = async (row: InboxRow) => {
    list.mockReturnValue(of({ items: [row], page: 1, pageSize: 25, totalCount: 1 }));
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(InboxPageComponent);
    await fixture.whenStable();
    refresh.mockClear();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLAnchorElement>('[data-testid="inbox-row"] a.ttl')!
      .click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    get.mockReset().mockReturnValue(of({}));
    refresh.mockReset().mockResolvedValue(undefined);
    changed$ = new Subject<void>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        noPhotos,
        { provide: ActivatedRoute, useValue: { queryParams: of({ tab: 'information' }) } },
        { provide: InboxApi, useValue: { list, get } },
        {
          provide: InboxCountsService,
          useValue: { counts: signal<InboxCounts | null>(null), changed$, refresh },
        },
      ],
    });
    TestBed.inject(LanguageService).set('en');
  });

  it('opens the document and reads its routing, as opening the row does, then updates the counts and lists', async () => {
    const changed = vi.fn();
    changed$.subscribe(changed);
    await follow(inboxRow());
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/documents/DOC-2026-0001');
    expect(get).toHaveBeenCalledExactlyOnceWith('RT-2026-00001');
    expect(refresh).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledOnce();
  });

  it.each<[string, Partial<InboxRow>]>([
    [
      'acknowledgment was asked for',
      { requiresAck: true, allowedActions: ['acknowledge', 'mark_read', 'return', 'open_record'] },
    ],
    [
      'it was acknowledged but not read',
      { requiresAck: true, acknowledgedAt: '2026-12-21T09:00:00Z' },
    ],
    [
      'the record is a work item',
      { subject: subject({ kind: 'work_item', link: '/work-items/WI-2026-0001' }) },
    ],
    [
      'the record is a letter',
      { subject: subject({ kind: 'correspondence', link: '/correspondence/IN-2026-0001' }) },
    ],
    ['it is already read', { status: 'completed', allowedActions: ['open_record'] }],
    ['the viewer is the sender', { direction: 'out', allowedActions: ['cancel', 'open_record'] }],
  ])('only opens the record when %s', async (_, p) => {
    const row = inboxRow(p);
    await follow(row);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(row.subject.link);
    expect(get).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('opens the document without waiting for the routing, and also when reading it fails', async () => {
    get.mockReturnValue(NEVER);
    await follow(inboxRow());
    expect(navigate).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    get.mockReturnValue(throwError(() => new Error('offline')));
    (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('a.ttl')!.click();
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(2);
    expect(refresh).not.toHaveBeenCalled();
  });
});
