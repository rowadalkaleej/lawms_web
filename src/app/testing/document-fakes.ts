import { Provider } from '@angular/core';
import { of } from 'rxjs';
import { UserPhotoService } from '../core/avatar/user-photo.service';
import { UserReference } from '../features/admin/admin.models';
import {
  DocumentDetail, DocumentListItem, DocumentMeta, DocumentPersonOption, DocumentVersion,
} from '../features/documents/data/document.models';

// Test-only documents (feature 11).

export const person = (id: string, name = `Test ${id}`): UserReference => ({ id, fullNameEn: name, fullNameAr: name });
export const personOption = (id: string, p: Partial<DocumentPersonOption> = {}): DocumentPersonOption => ({
  user: person(id), jobTitleEn: null, jobTitleAr: null, isAvailable: true, canBeNamed: true, onRecord: false, ...p,
});

export const documentMeta: DocumentMeta = {
  categories: [{ id: 'c1', code: 'agreements', nameEn: 'Agreements', nameAr: 'اتفاقيات', color: null, isActive: true }],
  limits: { uploadsEnabled: true, allowedExtensions: ['.pdf', '.docx'], maxFileBytes: 1000, maxVersions: 50, maxPeople: 50 },
  canCreate: true, canManage: true, canHold: false,
};

export const documentVersion = (number: number, p: Partial<DocumentVersion> = {}): DocumentVersion => ({
  number, name: `lease-v${number}.pdf`, kind: 'pdf', sizeBytes: 100, note: null, uploadedBy: person('u2'), uploadedAtUtc: '2026-12-20T09:00:00Z', approved: null,
  withdrawn: null, scanStatus: 'clean', canPreview: true, canDownload: true, canApprove: false, canUnapprove: false, canWithdraw: false, ...p,
});

export const documentDetail = (p: Partial<DocumentDetail> = {}): DocumentDetail => ({
  id: 'd1', reference: 'DOC-2026-0001', title: 'Lease agreement', category: documentMeta.categories[0], description: null, confidentiality: 'internal',
  ownConfidentiality: 'internal', audience: 'record', people: [person('u2')], link: null, currentNumber: 1, approvedNumber: null, lastNumber: 1,
  versions: [documentVersion(1)], legalHold: null, createdBy: person('u2'), createdAtUtc: '2026-12-20T09:00:00Z', updatedAtUtc: '2026-12-20T09:00:00Z', archived: null,
  recordArchived: false, allowedActions: [], version: 7, ...p,
});

export const documentRow = (p: Partial<DocumentListItem> = {}): DocumentListItem => ({
  id: 'd1', reference: 'DOC-2026-0001', title: 'Lease agreement', category: documentMeta.categories[0], confidentiality: 'internal', link: null, currentNumber: 2,
  approvedNumber: null, kind: 'pdf', updatedAtUtc: '2026-12-20T09:00:00Z', updatedBy: person('u2'), onHold: false, archived: false, ...p,
});

/** Avatars never ask the network. */
export const noPhotos: Provider = { provide: UserPhotoService, useValue: { load: () => Promise.resolve(null) } };
export const emptyPage = () => of({ items: [], page: 1, pageSize: 25, totalCount: 0 });
