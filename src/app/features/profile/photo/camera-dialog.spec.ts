import { cameraProblem } from './camera-dialog.component';

describe('cameraProblem', () => {
  it('tells blocked, missing and other camera failures apart', () => {
    expect(cameraProblem({ name: 'NotAllowedError' })).toBe('profile.photo.cameraBlocked');
    expect(cameraProblem({ name: 'NotFoundError' })).toBe('profile.photo.cameraNone');
    expect(cameraProblem({ name: 'NotReadableError' })).toBe('profile.photo.cameraNone');
    expect(cameraProblem(new Error('x'))).toBe('profile.photo.cameraFailed');
    expect(cameraProblem(null)).toBe('profile.photo.cameraFailed');
  });
});
