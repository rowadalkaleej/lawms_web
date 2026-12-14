import { photoProblem } from './profile.component';

describe('photoProblem', () => {
  it('accepts JPEG, PNG and WebP up to 2 MB', () => {
    expect(photoProblem({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(photoProblem({ type: 'image/png', size: 2 * 1024 * 1024 })).toBeNull();
    expect(photoProblem({ type: 'image/webp', size: 10 })).toBeNull();
  });

  it('rejects other types, empty and large files', () => {
    expect(photoProblem({ type: 'image/gif', size: 10 })).toBe('errors.Photo.UnsupportedType');
    expect(photoProblem({ type: 'image/svg+xml', size: 10 })).toBe('errors.Photo.UnsupportedType');
    expect(photoProblem({ type: 'image/png', size: 0 })).toBe('errors.Photo.Empty');
    expect(photoProblem({ type: 'image/png', size: 2 * 1024 * 1024 + 1 })).toBe('errors.Photo.TooLarge');
  });
});
