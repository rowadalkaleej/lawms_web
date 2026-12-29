import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { API_BASE_URL } from '../../core/http/api-base-url';
import { P } from '../../core/auth/permissions';
import { LanguageService } from '../../core/i18n/language.service';
import { visibleNav } from '../../layout/nav';
import { PersonPickerComponent } from '../../shared/person-picker/person-picker.component';
import { person } from '../../testing/document-fakes';
import { HandoverDialogComponent, HandoverKind, HandoverRow, HandoversComponent } from './handovers.component';

describe('handovers', () => {
  const row: HandoverRow = { kind: 'document', reference: 'DOC-2026-0004', leftBy: person('u9', 'Test Leaver') };
  beforeEach(() => {
    row.kind = 'document';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: '/api' }, { provide: MAT_DIALOG_DATA, useValue: row }, { provide: MatDialogRef, useValue: {} },
      ],
    });
    TestBed.inject(LanguageService).set('en');
  });

  it('lists a document that nobody assigned can open, by reference only', async () => {
    const fixture = TestBed.createComponent(HandoversComponent);
    TestBed.inject(HttpTestingController).expectOne('/api/handovers').flush([row]);
    await fixture.whenStable();
    const line = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="handover-row"]');
    expect(line?.textContent).toMatch(/DOC-2026-0004.*Document.*Test Leaver left/s);
  });

  it.each<[HandoverKind, string | null]>([['document', null], ['report', 'reports.create']])('asks for someone who can take over a %s', async (kind, permission) => {
    row.kind = kind;
    const fixture = TestBed.createComponent(HandoverDialogComponent);
    await fixture.whenStable();
    expect((fixture.debugElement.query(By.directive(PersonPickerComponent)).componentInstance as PersonPickerComponent).permission()).toBe(permission);
  });

  it('is in the menu of someone who manages documents', () => {
    const routes = (permission: string) => visibleNav((p) => p === permission).flatMap((g) => g.items.map((i) => i.route));
    expect(routes(P.documents.manage)).toContain('/handovers');
    expect(routes(P.documents.read)).not.toContain('/handovers');
  });
});
