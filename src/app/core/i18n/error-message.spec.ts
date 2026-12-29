import { TestBed } from '@angular/core/testing';
import { ApiError } from '../http/api-error';
import { errorMessage } from './error-message';
import { LanguageService } from './language.service';

describe('errorMessage for a blocked delete', () => {
  const blocked = (module: string, reasons: unknown) => {
    const language = TestBed.inject(LanguageService);
    language.set('en');
    return errorMessage(language, new ApiError(409, `${module}.DeleteBlocked`, {}, { reasons }));
  };

  it.each(['WorkItem', 'Task', 'Report'])('names the held documents by reference (%s)', (module) => {
    const text = blocked(module, ['DOC-2026-0004', 'DOC-2026-0009']);
    expect(text).toContain('Documents under legal hold');
    expect(text).toContain('DOC-2026-0004');
    expect(text).toContain('DOC-2026-0009');
  });

  it('explains the codes it knows and keeps the plain message for the rest', () => {
    expect(blocked('WorkItem', ['has_letters'])).toBe('This item cannot be deleted now. It has letters.');
    expect(blocked('WorkItem', ['has_documents'])).toBe('This item cannot be deleted now. It has documents.');
    expect(blocked('WorkItem', ['something_new', 5])).toBe('This item cannot be deleted now.');
    expect(blocked('WorkItem', undefined)).toBe('This item cannot be deleted now.');
  });
});
