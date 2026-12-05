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
  };
  let send: jest.SpyInstance;

  beforeAll(() => {
    process.env.S3_BUCKET_NAME = 'test-bucket';
    process.env.S3_ACCESS_KEY_ID = 'test-access-key';
    process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
    process.env.S3_REGION = 'test-region';
    process.env.S3_ENDPOINT = 'http://localhost:9000';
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
    expect(send.mock.calls[0][0].input).toEqual(expect.objectContaining({
      Bucket: 'test-bucket',
      Key: expect.stringMatching(/^avatars\/[0-9a-f-]{36}\.png$/),
      ContentType: 'image/png',
      CacheControl: 'public, max-age=31536000, immutable',
    }));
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
