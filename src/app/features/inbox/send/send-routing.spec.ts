import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { PersonPickerComponent } from '../../../shared/person-picker/person-picker.component';
import { noPhotos, person, personOption } from '../../../testing/document-fakes';
import { InboxApi } from '../data/inbox.api';
import { PurposeMeta, RoutingPreview, SendTarget } from '../data/inbox.models';
import { INSTRUCTIONS_MAX, SendRoutingDialogComponent, sendProblems } from './send-routing.dialog';

const rule = (p: Partial<PurposeMeta>): PurposeMeta => ({
  key: 'action', nameEn: '', nameAr: '', singleRecipient: false, allowsDue: true, ackDefault: false, ackFixed: false, opensPending: true, needsInstructions: false, ...p,
});

describe('send routing checks', () => {
  it('needs a purpose and a recipient', () => {
    expect(sendProblems(null, 1, 20, '', 0, false, false)).toEqual(['inbox.send.pickPurpose']);
    expect(sendProblems(rule({}), 0, 20, '', 0, false, false)).toEqual(['inbox.send.pickRecipient']);
    expect(sendProblems(rule({}), 2, 20, '', 0, false, false)).toEqual([]);
  });

  it('limits recipients: one for delegation and transfer, the admin maximum otherwise', () => {
    expect(sendProblems(rule({ key: 'transfer', singleRecipient: true }), 2, 20, '', 0, false, false)).toContain('inbox.send.tooMany');
    expect(sendProblems(rule({}), 21, 20, '', 0, false, false)).toContain('inbox.send.tooMany');
  });

  it('requires instructions where the purpose needs them, and caps their length', () => {
    expect(sendProblems(rule({ key: 'coordination', needsInstructions: true }), 1, 20, '  a ', 0, false, false)).toContain('inbox.send.instructionsRequired');
    expect(sendProblems(rule({}), 1, 20, 'x'.repeat(INSTRUCTIONS_MAX + 1), 0, false, false)).toContain('inbox.send.instructionsTooLong');
  });

  it('blocks refused people and unconfirmed additions to a confidential record', () => {
    expect(sendProblems(rule({}), 2, 20, '', 1, false, false)).toContain('inbox.send.removeRefused');
    expect(sendProblems(rule({}), 1, 20, '', 0, true, false)).toContain('inbox.send.confirmAdd');
    expect(sendProblems(rule({}), 1, 20, '', 0, true, true)).toEqual([]);
  });
});

describe('sending a document', () => {
  const [reader, outsider] = [personOption('u2', { user: person('u2', 'Test Reader') }), personOption('u3', { user: person('u3', 'Test Outsider') })];
  const send = vi.fn();
  const close = vi.fn();
  let fixture: ComponentFixture<SendRoutingDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (id: string) => el().querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
  const press = async () => { el().querySelector<HTMLButtonElement>('[data-testid="rt-send"]')!.click(); await fixture.whenStable(); fixture.detectChanges(); };

  const pick = async (preview: Partial<RoutingPreview>, people = [reader]) => {
    const target: SendTarget = { kind: 'document', id: 'd1', reference: 'DOC-2026-0001', title: null, purposes: ['information'] };
    TestBed.configureTestingModule({
      providers: [
        noPhotos, { provide: MAT_DIALOG_DATA, useValue: target }, { provide: MatDialogRef, useValue: { close } },
        {
          provide: InboxApi, useValue: {
            meta: () => of({ purposes: [rule({ key: 'information', allowsDue: false })], maxRecipients: 20 }), send,
            preview: () => of({ ok: [], willBeAdded: [], refused: [], warnings: [], prefilledDueDate: null, ...preview }),
          },
        },
      ],
    });
    TestBed.inject(LanguageService).set('en');
    fixture = TestBed.createComponent(SendRoutingDialogComponent);
    await fixture.whenStable();
    fixture.debugElement.query(By.directive(PersonPickerComponent)).componentInstance.selected.set(people);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 250));
    await fixture.whenStable();
  };
  beforeEach(() => { close.mockReset(); send.mockReset().mockReturnValue(of({ sendId: 's1', routings: [], addedToWorkItem: [], warnings: [] })); });

  it('says who will be able to open it, and sends only after that is confirmed', async () => {
    await pick({ willBeAdded: [reader.user] });
    expect(text('picked-state')).toBe('Will be able to open this document');
    expect(text('rt-add-members')).toBe('Will be able to open this document: Test Reader');
    await press();
    expect(send).not.toHaveBeenCalled();
    el().querySelector<HTMLInputElement>('[data-testid="rt-add-members"] input')!.click();
    await press();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ subjectKind: 'document', purpose: 'information', recipientIds: ['u2'], addAsMembers: true }));
    expect(close).toHaveBeenCalled();
  });

  it('refuses by name someone who can not be given access', async () => {
    await pick({ ok: [reader.user], refused: [{ userId: 'u3', reason: 'cannot_add' }] }, [reader, outsider]);
    expect(text('rt-refused')).toBe("Test Outsider: can't open this document and you can't add them");
    await press();
    expect(send).not.toHaveBeenCalled();
  });
});
