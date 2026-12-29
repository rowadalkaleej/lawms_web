import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon.component';
import { IconName } from '../../../core/ui/icons';
import { DocumentLink, DocumentLinkKind } from '../data/document.models';
import { approvalLabel } from './document-rules';

export const LINK_ICONS: Record<DocumentLinkKind, IconName> = { work_item: 'briefcase', task: 'tasks', report: 'report', correspondence: 'mail' };
const LINK_ROUTES: Record<DocumentLinkKind, string> = { work_item: '/work-items', task: '/tasks', report: '/reports', correspondence: '/correspondence' };

/** "Legal hold": red, with a lock and the words (LH2). */
@Component({
  selector: 'lawms-document-hold',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  template: `<span class="wi-chip hold" data-testid="document-hold"><lawms-icon name="lock" [size]="13" />{{ 'documents.onHold' | t }}</span>`,
  styles: `.hold { background: var(--lawms-red-text); color: #fff; font-weight: 600; }`,
})
export class DocumentHoldChipComponent {}

/** "Approved", "Approved by default" or "Approved: version 2" (03-design §6). */
@Component({
  selector: 'lawms-document-approval',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `@if (label(); as l) { <span class="wi-chip ok" data-testid="document-approval"><lawms-icon name="check" [size]="13" />{{ language.t(l.key, l.params) }}</span> }`,
  styles: `.ok { background: #e3f5ea; color: var(--lawms-green-text); }`,
})
export class DocumentApprovalChipComponent {
  readonly current = input.required<number | null>();
  readonly approved = input.required<number | null>();
  readonly byDefault = input(false);
  protected readonly language = inject(LanguageService);
  protected readonly label = computed(() => approvalLabel(this.current(), this.approved(), this.byDefault()));
}

/** The linked record by its reference, or that there is one the person can't open (LK8). */
@Component({
  selector: 'lawms-document-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, TranslatePipe],
  template: `
    @if (link(); as l) {
      @if (l.hidden || !l.kind) { <span class="lnk hidden" data-testid="document-link-hidden"><lawms-icon name="lock" [size]="14" />{{ 'documents.linkHidden' | t }}</span> }
      @else {
        <span class="lnk" data-testid="document-link"><lawms-icon [name]="icons[l.kind]" [size]="14" [label]="'documents.linkKind.' + l.kind | t" />
          @if (open()) { <a class="ltr" [routerLink]="[routes[l.kind], l.reference]">{{ l.reference }}</a> } @else { <span class="ltr">{{ l.reference }}</span> }</span>
        @if (open() && l.title) { <small>{{ l.title }}</small> }
      }
    } @else { <span class="hidden">{{ 'documents.noLink' | t }}</span> }
  `,
  styles: `
    :host { display: inline-flex; flex-direction: column; gap: 2px; min-width: 0; }
    .lnk { display: inline-flex; align-items: center; gap: 6px; } .hidden, small { color: var(--lawms-muted); } small { font-size: 12.5px; overflow-wrap: anywhere; }
  `,
})
export class DocumentLinkComponent {
  readonly link = input.required<DocumentLink | null>();
  /** With a link to the record's page and its title. */
  readonly open = input(false);
  protected readonly icons = LINK_ICONS;
  protected readonly routes = LINK_ROUTES;
}

export const DOCUMENT_CHIPS = [DocumentHoldChipComponent, DocumentApprovalChipComponent, DocumentLinkComponent] as const;
