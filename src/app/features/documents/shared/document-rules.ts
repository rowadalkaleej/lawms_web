import { ApiError } from '../../../core/http/api-error';
import { Confidentiality, DOCUMENT_LIMITS, DocumentAction, DocumentAudience, DocumentLinkKind, DocumentVersion } from '../data/document.models';

/** The title a new document starts with: its file name without the extension (03-design §2). */
export function titleFromFileName(name: string): string {
  return name.trim().replace(/\.[^.\s]+$/, '').replace(/\s+/g, ' ').trim().slice(0, DOCUMENT_LIMITS.titleMax).trim();
}

const MENU_ORDER: readonly DocumentAction[] = [
  'edit', 'link', 'change_people', 'change_level', 'place_hold', 'release_hold', 'archive', 'unarchive', 'delete',
];

/** One main button, "New version"; everything else the server allows goes in the menu (06-frontend §2). `send` has its own button. */
export function documentActions(allowed: readonly DocumentAction[]): { primary: DocumentAction | null; menu: DocumentAction[] } {
  return { primary: allowed.includes('add_version') ? 'add_version' : null, menu: MENU_ORDER.filter((a) => allowed.includes(a)) };
}

/** Label of an action; the level change says where it goes. */
export function actionLabel(a: DocumentAction, ownLevel: Confidentiality): string {
  return `documents.actions.${a === 'change_level' ? (ownLevel === 'internal' ? 'make_restricted' : 'make_internal') : a}`;
}

export interface TextKey { key: string; params?: Record<string, string | number>; }

/** "Approved" when the current version has the mark, "Approved: version 2" when an older one does (03-design §6). */
export function approvalLabel(current: number | null, approved: number | null, byDefault = false): TextKey | null {
  if (approved === null) return null;
  if (approved !== current) return { key: 'documents.approvedVersion', params: { n: approved } };
  return { key: byDefault ? 'documents.approvedByDefault' : 'documents.approved' };
}

/** A saved copy says where it came from (03-design §5). */
export function downloadName(reference: string, v: Pick<DocumentVersion, 'number' | 'name'>): string {
  return `${reference} v${v.number} - ${v.name ?? ''}`;
}

/** PDF files and pictures are shown in the app; everything else is downloaded. */
export function isPreviewed(v: Pick<DocumentVersion, 'canPreview' | 'kind'> | null | undefined): boolean {
  return !!v?.canPreview && (v.kind === 'pdf' || v.kind === 'image');
}

/** Someone else changed the document since it was loaded: what is on the screen is out of date. */
export function isConflict(e: unknown): boolean { return e instanceof ApiError && e.code === 'Document.Concurrency'; }

/** DR5: someone added a version while this one was being prepared. */
export function outdatedVersion(e: unknown): { number: number; name: string | null } | null {
  if (!(e instanceof ApiError) || e.code !== 'Document.VersionOutdated' || typeof e.extras['number'] !== 'number') return null;
  return { number: e.extras['number'], name: typeof e.extras['name'] === 'string' ? e.extras['name'] : null };
}

export interface WhoInput {
  level: Confidentiality | null; audience: DocumentAudience | null;
  /** The linked record; null without one, or when it can't be named to this person. */
  reference: string | null;
  /** There is a linked record, but this person can't open it (LK8). */
  hidden?: boolean;
  recordPeople: number | null;
  /** Named people, the person who adds the document included. */
  named: number;
  /** Those of them who are not on the record. */
  offRecord: number;
  /** The only named person is the person reading this. */
  isMe: boolean;
}
export interface WhoWillSee { key: string; params: Record<string, string | number>; /** Ends with "and the department manager". */ manager: boolean; }

/** The line under the form: who will be able to open the document (03-design §4). Null while that is not decided yet. */
export function whoWillSee(w: WhoInput): WhoWillSee | null {
  const line = (key: string, params: Record<string, string | number> = {}, manager = true) => ({ key: `documents.who.${key}`, params, manager });
  if (!w.level) return null;
  if (w.level === 'internal') return w.hidden ? line('everyoneOnHiddenRecord', {}, false) : w.reference ? line('everyoneOnRecord', { reference: w.reference }, false) : line('everyone', {}, false);
  if (!w.audience) return null;
  if (w.audience === 'named') return w.named > 1 ? line('named', { n: w.named }) : line(w.isMe ? 'onlyYou' : 'namedOne');
  if (!w.reference) return line('recordHidden');
  if (w.recordPeople === null) return line('recordUncounted', { reference: w.reference });
  const params = { reference: w.reference, n: w.recordPeople };
  return w.offRecord ? line('recordPlus', { ...params, more: w.offRecord }) : line('record', params);
}

/** `others`: named people besides the person who adds the document. */
export interface AudienceAnswer { audience: DocumentAudience | null; others: number; onlyMe: boolean; }

/** "Who is it for?" is answered when the record's people are chosen, someone is named, or "only me" is confirmed. */
export function audienceAnswered(a: AudienceAnswer): boolean {
  return a.audience === 'record' || (a.audience === 'named' && (a.others > 0 || a.onlyMe));
}

export interface AddForm {
  hasFile: boolean; title: string; categoryId: string; description: string; note: string; unpicked: boolean; level: Confidentiality | null;
  recordRestricted: boolean; audience: AudienceAnswer;
}
export type AddProblem = 'file' | 'title' | 'category' | 'description' | 'note' | 'link' | 'level' | 'people';

export function titleOk(title: string): boolean {
  const n = title.trim().length;
  return n >= DOCUMENT_LIMITS.titleMin && n <= DOCUMENT_LIMITS.titleMax;
}

/** What still stops the add form (the server checks the same rules again). */
export function addProblems(f: AddForm): AddProblem[] {
  const out: AddProblem[] = [];
  if (!f.hasFile) out.push('file');
  if (!titleOk(f.title)) out.push('title');
  if (!f.categoryId) out.push('category');
  if (f.description.trim().length > DOCUMENT_LIMITS.descriptionMax) out.push('description');
  if (f.note.trim().length > DOCUMENT_LIMITS.noteMax) out.push('note');
  if (f.unpicked) out.push('link');
  if (!f.level || (f.level === 'internal' && f.recordRestricted)) out.push('level');
  else if (f.level === 'restricted' && !audienceAnswered(f.audience)) out.push('people');
  return out;
}

const PARAM: Record<DocumentLinkKind, string> = { work_item: 'workItem', task: 'task', report: 'report', correspondence: 'letter' };

/** The add form's inputs and query string for a record, and for one of its files ("Save as document"). */
export function addDocumentQuery(kind: DocumentLinkKind, reference: string, attachment?: string): Record<string, string> {
  return { [PARAM[kind]]: reference, ...(attachment ? { attachment } : {}) };
}
