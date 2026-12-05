import { validate } from 'class-validator';
import { CreateAnnouncementDto } from './admin.dto';

describe('CreateAnnouncementDto', () => {
  function announcement(imageUrl: string) {
    return Object.assign(new CreateAnnouncementDto(), {
      title: 'Community update',
      body: 'A message for members.',
      imageUrl,
    });
  }

  it('accepts image URLs returned by the private media API', async () => {
    const errors = await validate(announcement('/api/v1/media/announcements/123e4567-e89b-12d3-a456-426614174000.png'));
    expect(errors).toHaveLength(0);
  });

  it('rejects arbitrary relative image paths', async () => {
    const errors = await validate(announcement('/uploads/image.png'));
    expect(errors.some(error => error.property === 'imageUrl')).toBe(true);
  });
});
