import { ApiError } from '../../../core/http/api-error';
import ar from '../../../core/i18n/ar.json';
import en from '../../../core/i18n/en.json';
import { DocumentAction, DocumentVersion } from '../data/document.models';
import {
  AddForm, WhoInput, actionLabel, addDocumentQuery, addProblems, approvalLabel, audienceAnswered, documentActions, downloadName, isPreviewed, outdatedVersion, titleFromFileName, whoWillSee,
} from './document-rules';

const has = (dict: unknown, key: string) => typeof key.split('.').reduce<unknown>((n, p) => (n as Record<string, unknown> | undefined)?.[p], dict) === 'string';
const version = (p: Partial<DocumentVersion>): DocumentVersion => ({
  number: 1, name: 'lease.pdf', kind: 'pdf', sizeBytes: 10, note: null, uploadedBy: null, uploadedAtUtc: '2026-12-20T09:00:00Z', approved: null, withdrawn: null,
  scanStatus: 'clean', canPreview: true, canDownload: true, canApprove: false, canUnapprove: false, canWithdraw: false, ...p,
});

describe('title from the file name', () => {
  it('drops the last extension only and cleans the spaces', () => {
    expect(titleFromFileName('Lease agreement.pdf')).toBe('Lease agreement');
    expect(titleFromFileName('  lease   v1.2.docx ')).toBe('lease v1.2');
    expect(titleFromFileName('عقد الإيجار.pdf')).toBe('عقد الإيجار');
    expect(titleFromFileName('README')).toBe('README');
  });

  it('is never longer than a title may be, and empty when the name is only an extension', () => {
    expect(titleFromFileName(`${'x'.repeat(250)}.pdf`)).toHaveLength(200);
    expect(titleFromFileName('.pdf')).toBe('');
  });
});

describe('allowed actions', () => {
  it('has one main button, "New version", and everything else in the menu', () => {
    expect(documentActions(['edit', 'add_version', 'change_people', 'archive'])).toEqual({ primary: 'add_version', menu: ['edit', 'change_people', 'archive'] });
    expect(documentActions(['place_hold', 'edit'])).toEqual({ primary: null, menu: ['edit', 'place_hold'] });
  });

  it('shows nothing the server does not allow and drops nothing it allows, except sending, which has its own button', () => {
    expect(documentActions([])).toEqual({ primary: null, menu: [] });
    const all: DocumentAction[] = ['delete', 'unarchive', 'archive', 'release_hold', 'place_hold', 'link', 'change_level', 'change_people', 'add_version', 'edit'];
    const { primary, menu } = documentActions([...all, 'send']);
    expect([primary, ...menu].sort()).toEqual([...all].sort());
    expect(documentActions(['send', 'made_up' as DocumentAction])).toEqual({ primary: null, menu: [] });
  });

  it('names the level change after where it goes', () => {
    expect(actionLabel('change_level', 'internal')).toBe('documents.actions.make_restricted');
    expect(actionLabel('change_level', 'restricted')).toBe('documents.actions.make_internal');
    expect(actionLabel('archive', 'internal')).toBe('documents.actions.archive');
  });
});

describe('version labels', () => {
  it('says "Approved" only for the current version, and names an older one', () => {
    expect(approvalLabel(2, null)).toBeNull();
    expect(approvalLabel(2, 2)).toEqual({ key: 'documents.approved' });
    expect(approvalLabel(2, 1)).toEqual({ key: 'documents.approvedVersion', params: { n: 1 } });
    expect(approvalLabel(null, 1)).toEqual({ key: 'documents.approvedVersion', params: { n: 1 } });
  });

  it('says when the current version was approved by default', () => {
    expect(approvalLabel(2, 2, true)).toEqual({ key: 'documents.approvedByDefault' });
    expect(approvalLabel(3, 2, true)).toEqual({ key: 'documents.approvedVersion', params: { n: 2 } });
  });

  it('names a downloaded copy after the document and version', () => {
    expect(downloadName('DOC-2026-0001', version({ number: 2, name: 'lease.pdf' }))).toBe('DOC-2026-0001 v2 - lease.pdf');
  });

  it('previews only PDF files and pictures the server serves', () => {
    expect(isPreviewed(version({}))).toBe(true);
    expect(isPreviewed(version({ kind: 'image' }))).toBe(true);
    expect(isPreviewed(version({ kind: 'word' }))).toBe(false);
    expect(isPreviewed(version({ canPreview: false }))).toBe(false);
    expect(isPreviewed(null)).toBe(false);
  });

  it('reads who added which version in the meantime', () => {
    expect(outdatedVersion(new ApiError(409, 'Document.VersionOutdated', {}, { number: 3, name: 'Test Employee' }))).toEqual({ number: 3, name: 'Test Employee' });
    expect(outdatedVersion(new ApiError(409, 'Document.VersionOutdated', {}, { number: 3, name: null }))).toEqual({ number: 3, name: null });
    expect(outdatedVersion(new ApiError(409, 'Document.SameFile'))).toBeNull();
    expect(outdatedVersion(new Error('x'))).toBeNull();
  });
});

describe('who will see it', () => {
  const base: WhoInput = { level: 'restricted', audience: 'named', reference: null, recordPeople: null, named: 1, offRecord: 0, isMe: true };
  const who = (p: Partial<WhoInput>) => whoWillSee({ ...base, ...p });

  it('says nothing before the level and the people are chosen', () => {
    expect(who({ level: null })).toBeNull();
    expect(who({ audience: null })).toBeNull();
  });

  it('names everyone for an internal document, and the record it is on', () => {
    expect(who({ level: 'internal', audience: null })).toEqual({ key: 'documents.who.everyone', params: {}, manager: false });
    expect(who({ level: 'internal', audience: null, reference: 'WI-2026-0001' })).toEqual({ key: 'documents.who.everyoneOnRecord', params: { reference: 'WI-2026-0001' }, manager: false });
    expect(who({ level: 'internal', audience: null, hidden: true })).toEqual({ key: 'documents.who.everyoneOnHiddenRecord', params: {}, manager: false });
  });

  it('names the people of the record with their number, and always the department manager', () => {
    expect(who({ audience: 'record', reference: 'WI-2026-0001', recordPeople: 5 })).toEqual({ key: 'documents.who.record', params: { reference: 'WI-2026-0001', n: 5 }, manager: true });
    expect(who({ audience: 'record', reference: 'WI-2026-0001', recordPeople: 5, named: 3, offRecord: 2 }))
      .toEqual({ key: 'documents.who.recordPlus', params: { reference: 'WI-2026-0001', n: 5, more: 2 }, manager: true });
    expect(who({ audience: 'record', reference: 'WI-2026-0001' })).toEqual({ key: 'documents.who.recordUncounted', params: { reference: 'WI-2026-0001' }, manager: true });
    expect(who({ audience: 'record' })).toEqual({ key: 'documents.who.recordHidden', params: {}, manager: true });
  });

  it('counts the named people, the one who adds it included', () => {
    expect(who({ named: 2 })).toEqual({ key: 'documents.who.named', params: { n: 2 }, manager: true });
    expect(who({ named: 1 })).toEqual({ key: 'documents.who.onlyYou', params: {}, manager: true });
    expect(who({ named: 1, isMe: false })).toEqual({ key: 'documents.who.namedOne', params: {}, manager: true });
  });

  it('has every text in both languages', () => {
    for (const key of ['everyone', 'everyoneOnRecord', 'everyoneOnHiddenRecord', 'record', 'recordPlus', 'recordUncounted', 'recordHidden', 'named', 'namedOne', 'onlyYou', 'manager']) {
      expect([key, has(en, `documents.who.${key}`), has(ar, `documents.who.${key}`)]).toEqual([key, true, true]);
    }
  });
});

describe('add form', () => {
  const ok: AddForm = {
    hasFile: true, title: 'Lease', categoryId: 'c1', description: '', note: '', unpicked: false, level: 'internal', recordRestricted: false,
    audience: { audience: null, others: 0, onlyMe: false },
  };

  it('accepts a complete internal document', () => { expect(addProblems(ok)).toEqual([]); });

  it('needs a file, a title, a category and a level', () => {
    expect(addProblems({ ...ok, hasFile: false, title: ' a ', categoryId: '', level: null })).toEqual(['file', 'title', 'category', 'level']);
  });

  it('is not saved while a typed link is not picked from the list', () => { expect(addProblems({ ...ok, unpicked: true })).toEqual(['link']); });

  it('is never internal on a restricted record', () => { expect(addProblems({ ...ok, recordRestricted: true })).toEqual(['level']); });

  it('asks who a restricted document is for: the record, named people, or "only me"', () => {
    const restricted = (audience: AddForm['audience']) => addProblems({ ...ok, level: 'restricted', audience });
    expect(restricted({ audience: null, others: 2, onlyMe: true })).toEqual(['people']);
    expect(restricted({ audience: 'named', others: 0, onlyMe: false })).toEqual(['people']);
    expect(restricted({ audience: 'named', others: 0, onlyMe: true })).toEqual([]);
    expect(restricted({ audience: 'named', others: 1, onlyMe: false })).toEqual([]);
    expect(restricted({ audience: 'record', others: 0, onlyMe: false })).toEqual([]);
    expect(audienceAnswered({ audience: 'named', others: 0, onlyMe: false })).toBe(false);
  });
});

describe('opening the add form from a record', () => {
  it('passes the record by its kind, and one of its files when a copy is saved', () => {
    expect(addDocumentQuery('work_item', 'WI-2026-0001')).toEqual({ workItem: 'WI-2026-0001' });
    expect(addDocumentQuery('correspondence', 'COR-2026-0001', 'f1')).toEqual({ letter: 'COR-2026-0001', attachment: 'f1' });
  });
});
