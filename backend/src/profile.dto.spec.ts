import { validate } from 'class-validator';
import { UpdateProfileDto } from './profile.dto';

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
