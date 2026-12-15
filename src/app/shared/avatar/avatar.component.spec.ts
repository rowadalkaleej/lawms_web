import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UserPhotoService } from '../../core/avatar/user-photo.service';
import { AvatarComponent } from './avatar.component';

@Component({
  imports: [AvatarComponent],
  template: `<lawms-avatar [userId]="id()" name="Sara Test" [gender]="gender()" [photoVersion]="version()" [size]="48" />`,
})
class HostComponent {
  readonly id = signal<string | null>('u1');
  readonly gender = signal<string | null>(null);
  readonly version = signal<string | null>(null);
}

describe('AvatarComponent', () => {
  const load = vi.fn<(id: string, v: string) => Promise<string | null>>();

  beforeEach(() => {
    load.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: UserPhotoService, useValue: { load } }] });
  });

  async function render(setup: (h: HostComponent) => void = () => undefined) {
    const fixture = TestBed.createComponent(HostComponent);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement.querySelector('lawms-avatar') as HTMLElement;
    return { fixture, host };
  }

  it('shows the initial when there is no gender and no photo', async () => {
    const { host } = await render();
    expect(host.dataset['avatar']).toBe('initial');
    expect(host.textContent?.trim()).toBe('S');
    expect(host.style.width).toBe('48px');
    expect(load).not.toHaveBeenCalled();
  });

  it('shows the default picture for the gender', async () => {
    const male = await render((h) => h.gender.set('male'));
    expect(male.host.querySelector('img')?.getAttribute('src')).toBe('avatars/male.svg');
    const female = await render((h) => h.gender.set('female'));
    expect(female.host.querySelector('img')?.getAttribute('src')).toBe('avatars/female.svg');
    expect(female.host.querySelector('img')?.getAttribute('alt')).toBe('Sara Test');
  });

  it('shows the uploaded photo when it loads', async () => {
    load.mockResolvedValue('blob:photo');
    const { host } = await render((h) => { h.gender.set('female'); h.version.set('v1'); });
    expect(load).toHaveBeenCalledWith('u1', 'v1', 96);
    expect(host.dataset['avatar']).toBe('photo');
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:photo');
  });

  it('falls back to the default when the photo cannot be loaded', async () => {
    load.mockResolvedValue(null);
    const { host } = await render((h) => { h.gender.set('male'); h.version.set('v1'); });
    expect(host.dataset['avatar']).toBe('default');
  });

  it('drops the old photo when the version is cleared', async () => {
    load.mockResolvedValue('blob:photo');
    const { fixture, host } = await render((h) => { h.gender.set('male'); h.version.set('v1'); });
    expect(host.dataset['avatar']).toBe('photo');
    fixture.componentInstance.version.set(null);
    fixture.detectChanges();
    expect(host.dataset['avatar']).toBe('default');
  });
});
