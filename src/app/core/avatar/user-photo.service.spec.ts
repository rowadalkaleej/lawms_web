import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../http/api-base-url';
import { UserPhotoService, photoSizeFor } from './user-photo.service';

describe('UserPhotoService', () => {
  let service: UserPhotoService;
  let backend: HttpTestingController;
  let created = 0;

  beforeEach(() => {
    created = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test/${++created}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: '/api' }],
    });
    service = TestBed.inject(UserPhotoService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.restoreAllMocks());

  it('fetches once per user and version and shares the object URL', async () => {
    const a = service.load('u1', 'v1');
    const b = service.load('u1', 'v1');
    const req = backend.expectOne((r) => r.url === '/api/users/u1/photo' && r.params.get('v') === 'v1');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['x'], { type: 'image/webp' }));
    expect(await a).toBe('blob:test/1');
    expect(await b).toBe('blob:test/1');
    backend.verify();
  });

  it('a new version is a new request', async () => {
    void service.load('u1', 'v1');
    backend.expectOne((r) => r.params.get('v') === 'v1').flush(new Blob(['x']));
    void service.load('u1', 'v2');
    backend.expectOne((r) => r.params.get('v') === 'v2').flush(new Blob(['y']));
    backend.verify();
  });

  it('returns null on 404 and tries again next time', async () => {
    const first = service.load('u2', 'v1');
    backend.expectOne('/api/users/u2/photo?v=v1&size=320').flush(null, { status: 404, statusText: 'Not Found' });
    expect(await first).toBeNull();
    void service.load('u2', 'v1');
    backend.expectOne('/api/users/u2/photo?v=v1&size=320');
  });

  it('forget revokes the user pictures', async () => {
    const url = service.load('u3', 'v1');
    backend.expectOne('/api/users/u3/photo?v=v1&size=320').flush(new Blob(['x']));
    await url;
    service.forget('u3');
    await Promise.resolve();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
    void service.load('u3', 'v1');
    backend.expectOne('/api/users/u3/photo?v=v1&size=320');
  });

  it('asks for the stored size and caches each size on its own', async () => {
    void service.load('u4', 'v1', 96);
    void service.load('u4', 'v1', 1080);
    backend.expectOne((r) => r.params.get('size') === '96').flush(new Blob(['s']));
    backend.expectOne((r) => r.params.get('size') === '1080').flush(new Blob(['l']));
    backend.verify();
  });
});

describe('photoSizeFor', () => {
  it('picks the smallest stored size that stays sharp on the screen', () => {
    expect(photoSizeFor(40, 1)).toBe(96);
    expect(photoSizeFor(40, 2)).toBe(96);
    expect(photoSizeFor(40, 3)).toBe(320);
    expect(photoSizeFor(96, 2)).toBe(320);
    expect(photoSizeFor(96, 4)).toBe(1080);
    expect(photoSizeFor(400, 1)).toBe(1080);
  });
});
