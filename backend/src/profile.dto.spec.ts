import { validate } from 'class-validator';
import { ChangePasswordDto, UpdateProfileDto } from './profile.dto';

describe('UpdateProfileDto social profiles', () => {
  it('accepts bio and valid Instagram and TikTok handles', async () => {
    const body = Object.assign(new UpdateProfileDto(), {
      bio: 'Engineering student',
      instagramHandle: 'brian.ireri',
      tiktokHandle: 'brian_irl',
    });

    await expect(validate(body)).resolves.toHaveLength(0);
  });

  it('accepts empty social handles to remove profile links', async () => {
    const body = Object.assign(new UpdateProfileDto(), {
      instagramHandle: '',
      tiktokHandle: '',
    });

    await expect(validate(body)).resolves.toHaveLength(0);
  });

  it('rejects social handles containing URL syntax', async () => {
    const body = Object.assign(new UpdateProfileDto(), {
      instagramHandle: 'https://instagram.com/member',
    });

    const errors = await validate(body);
    expect(errors.map(error => error.property)).toContain('instagramHandle');
  });
});

describe('ChangePasswordDto password policy', () => {
  it('accepts an 8-character alphanumeric password containing letters and numbers', async () => {
    const body = Object.assign(new ChangePasswordDto(), {
      currentPassword: 'current-password',
      newPassword: 'Campus24',
    });

    await expect(validate(body)).resolves.toHaveLength(0);
  });

  it.each(['Campu24', 'CampusPass', '12345678', 'Campus2!'])('rejects invalid new password %s', async newPassword => {
    const body = Object.assign(new ChangePasswordDto(), {
      currentPassword: 'current-password',
      newPassword,
    });

    const errors = await validate(body);
    expect(errors.map(error => error.property)).toContain('newPassword');
  });
});
