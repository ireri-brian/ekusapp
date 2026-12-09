import { BadRequestException } from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import type { Express } from 'express';
import { ImageStorageService } from './image-storage.service';

describe('ImageStorageService', () => {
  const service = new ImageStorageService();
  const previousEnvironment = {
    S3_BUCKET_NAME: process.env.S3_BUCKET_NAME,
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY,
    S3_REGION: process.env.S3_REGION,
    S3_ENDPOINT: process.env.S3_ENDPOINT,
    S3_BUCKET_NAME_MEDIA: process.env.S3_BUCKET_NAME_MEDIA,
    S3_ACCESS_KEY_ID_MEDIA: process.env.S3_ACCESS_KEY_ID_MEDIA,
    S3_SECRET_ACCESS_KEY_MEDIA: process.env.S3_SECRET_ACCESS_KEY_MEDIA,
    S3_REGION_MEDIA: process.env.S3_REGION_MEDIA,
    S3_ENDPOINT_MEDIA: process.env.S3_ENDPOINT_MEDIA,
    S3_BUCKET_NAME_RELEASES: process.env.S3_BUCKET_NAME_RELEASES,
    S3_ACCESS_KEY_ID_RELEASES: process.env.S3_ACCESS_KEY_ID_RELEASES,
    S3_SECRET_ACCESS_KEY_RELEASES: process.env.S3_SECRET_ACCESS_KEY_RELEASES,
  };
  let send: jest.SpyInstance;

  beforeAll(() => {
    process.env.S3_BUCKET_NAME = 'test-bucket';
    process.env.S3_ACCESS_KEY_ID = 'test-access-key';
    process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
    process.env.S3_REGION = 'test-region';
    process.env.S3_ENDPOINT = 'http://localhost:9000';
    process.env.S3_BUCKET_NAME_MEDIA = 'test-social-bucket';
    process.env.S3_ACCESS_KEY_ID_MEDIA = 'test-media-access-key';
    process.env.S3_SECRET_ACCESS_KEY_MEDIA = 'test-media-secret-key';
    process.env.S3_REGION_MEDIA = 'test-media-region';
    process.env.S3_ENDPOINT_MEDIA = 'http://media-localhost:9000';
    process.env.S3_BUCKET_NAME_RELEASES = 'test-releases-bucket';
    process.env.S3_ACCESS_KEY_ID_RELEASES = 'test-release-access-key';
    process.env.S3_SECRET_ACCESS_KEY_RELEASES = 'test-release-secret-key';
    send = jest.spyOn(S3Client.prototype, 'send').mockImplementation(async () => ({} as never));
  });

  afterAll(() => {
    send.mockRestore();
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(() => send.mockClear());

  it('stores supported image bytes using the detected content type and a stable media URL', async () => {
    const file = {
      fieldname: 'file',
      originalname: 'profile.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 8,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } satisfies Express.Multer.File;

    const stored = await service.storeImage('avatars', file);

    expect(stored.url).toMatch(/^\/api\/v1\/media\/avatars\/[0-9a-f-]{36}\.png$/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      input: expect.objectContaining({
        Bucket: 'test-bucket',
        Key: expect.stringMatching(/^avatars\/[0-9a-f-]{36}\.png$/),
        ContentType: 'image/png',
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    }));
  });

  it('stores social images in the separate media bucket and reads them from that bucket', async () => {
    const file = {
      fieldname: 'file',
      originalname: 'post.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 8,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } satisfies Express.Multer.File;

    await service.storeImage('social', file);

    expect(send).toHaveBeenNthCalledWith(1, expect.objectContaining({
      input: expect.objectContaining({
        Bucket: 'test-social-bucket',
        Key: expect.stringMatching(/^social\/[0-9a-f-]{36}\.png$/),
      }),
    }));

    send.mockResolvedValueOnce({
      Body: { transformToByteArray: () => Promise.resolve(Buffer.from('image')) },
      ContentType: 'image/png',
    });
    await service.readImage('social', '00000000-0000-0000-0000-000000000000.png');

    expect(send).toHaveBeenNthCalledWith(2, expect.objectContaining({
      input: {
        Bucket: 'test-social-bucket',
        Key: 'social/00000000-0000-0000-0000-000000000000.png',
      },
    }));
  });

  it('deletes only validated social image keys from the media bucket', async () => {
    await service.deleteSocialImage('/api/v1/media/social/00000000-0000-0000-0000-000000000000.png');

    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      input: {
        Bucket: 'test-social-bucket',
        Key: 'social/00000000-0000-0000-0000-000000000000.png',
      },
    }));
  });

  it('stores chat images in the social bucket under a private messaging prefix', async () => {
    const file = {
      fieldname: 'file',
      originalname: 'message.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 8,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } satisfies Express.Multer.File;

    const stored = await service.storeMessageImage(file);

    expect(stored).toMatchObject({ mimeType: 'image/png', sizeBytes: 8 });
    expect(stored.objectKey).toMatch(/^messages\/[0-9a-f-]{36}\.png$/);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      input: expect.objectContaining({
        Bucket: 'test-social-bucket',
        Key: stored.objectKey,
        ContentType: 'image/png',
        CacheControl: 'private, no-store',
      }),
    }));
  });

  it('rejects invalid URLs when deleting social images', async () => {
    await expect(service.deleteSocialImage('/api/v1/media/avatars/invalid.png')).rejects.toBeInstanceOf(BadRequestException);
    expect(send).not.toHaveBeenCalled();
  });

  it('rejects social storage configured with the essential bucket', async () => {
    const mediaBucket = process.env.S3_BUCKET_NAME_MEDIA;
    process.env.S3_BUCKET_NAME_MEDIA = process.env.S3_BUCKET_NAME;
    const file = {
      fieldname: 'file',
      originalname: 'post.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 8,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } satisfies Express.Multer.File;

    try {
      await expect(service.storeImage('social', file)).rejects.toThrow(
        'Social media storage must use its own bucket and credentials.',
      );
      expect(send).not.toHaveBeenCalled();
    } finally {
      process.env.S3_BUCKET_NAME_MEDIA = mediaBucket;
    }
  });

  it('rejects social storage configured with the release bucket', async () => {
    const releaseBucket = process.env.S3_BUCKET_NAME_RELEASES;
    process.env.S3_BUCKET_NAME_RELEASES = process.env.S3_BUCKET_NAME_MEDIA;
    const file = {
      fieldname: 'file',
      originalname: 'post.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 8,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    } satisfies Express.Multer.File;

    try {
      await expect(service.storeMessageImage(file)).rejects.toThrow(
        'Social media storage must use its own bucket and credentials.',
      );
      expect(send).not.toHaveBeenCalled();
    } finally {
      process.env.S3_BUCKET_NAME_RELEASES = releaseBucket;
    }
  });

  it('rejects file contents that are not a supported image format', async () => {
    const file = {
      fieldname: 'file',
      originalname: 'payload.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 12,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.from('<svg></svg>'),
    } satisfies Express.Multer.File;

    await expect(service.storeImage('avatars', file)).rejects.toBeInstanceOf(BadRequestException);
    expect(send).not.toHaveBeenCalled();
  });
});
