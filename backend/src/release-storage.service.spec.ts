import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import type { Express } from 'express';
import { ReleaseStorageService } from './release-storage.service';

describe('ReleaseStorageService', () => {
  const service = new ReleaseStorageService();
  const environmentKeys = [
    'S3_BUCKET_NAME_RELEASES',
    'S3_ACCESS_KEY_ID_RELEASES',
    'S3_SECRET_ACCESS_KEY_RELEASES',
    'S3_REGION_RELEASES',
    'S3_ENDPOINT_RELEASES',
    'S3_PUBLIC_BASE_URL_RELEASES',
    'S3_BUCKET_NAME',
    'S3_BUCKET_NAME_MEDIA',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
    'S3_ACCESS_KEY_ID_MEDIA',
    'S3_SECRET_ACCESS_KEY_MEDIA',
  ] as const;
  const previousEnvironment = Object.fromEntries(
    environmentKeys.map(key => [key, process.env[key]]),
  );
  let send: jest.SpyInstance;

  beforeAll(() => {
    process.env.S3_BUCKET_NAME_RELEASES = 'test-release-bucket';
    process.env.S3_ACCESS_KEY_ID_RELEASES = 'test-release-access-key';
    process.env.S3_SECRET_ACCESS_KEY_RELEASES = 'test-release-secret-key';
    process.env.S3_REGION_RELEASES = 'auto';
    process.env.S3_ENDPOINT_RELEASES = 'https://test-account.r2.cloudflarestorage.com';
    process.env.S3_PUBLIC_BASE_URL_RELEASES = 'https://releases.example.test';
    process.env.S3_BUCKET_NAME = 'test-essential-bucket';
    process.env.S3_BUCKET_NAME_MEDIA = 'test-social-bucket';
    process.env.S3_ACCESS_KEY_ID = 'test-essential-access-key';
    process.env.S3_SECRET_ACCESS_KEY = 'test-essential-secret-key';
    process.env.S3_ACCESS_KEY_ID_MEDIA = 'test-media-access-key';
    process.env.S3_SECRET_ACCESS_KEY_MEDIA = 'test-media-secret-key';
    send = jest.spyOn(S3Client.prototype, 'send').mockImplementation(async () => ({} as never));
  });

  afterAll(() => {
    send.mockRestore();
    for (const key of environmentKeys) {
      const value = previousEnvironment[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(() => send.mockClear());

  function apkFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
    return {
      fieldname: 'file',
      originalname: 'ekusa.apk',
      encoding: '7bit',
      mimetype: 'application/vnd.android.package-archive',
      size: 32,
      destination: '',
      filename: '',
      path: '',
      buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('AndroidManifest.xml')]),
      ...overrides,
    };
  }

  it('uploads to a stable key in the dedicated release bucket', async () => {
    const release = await service.storeLatestAndroidApk(apkFile());

    expect(release).toMatchObject({
      downloadUrl: 'https://releases.example.test/android/ekusa-latest.apk',
      fileName: 'ekusa-latest.apk',
      sizeBytes: 23,
    });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      input: expect.objectContaining({
        Bucket: 'test-release-bucket',
        Key: 'android/ekusa-latest.apk',
        ContentType: 'application/vnd.android.package-archive',
        CacheControl: 'no-cache, no-store, must-revalidate',
      }),
    }));
  });

  it('rejects invalid APK data without uploading it', async () => {
    await expect(service.storeLatestAndroidApk(apkFile({
      buffer: Buffer.from('not an apk'),
      size: 10,
    }))).rejects.toBeInstanceOf(BadRequestException);
    expect(send).not.toHaveBeenCalled();
  });

  it('rejects release storage that shares an existing bucket', async () => {
    process.env.S3_BUCKET_NAME_RELEASES = process.env.S3_BUCKET_NAME_MEDIA;
    try {
      await expect(service.getLatestAndroidApk()).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(send).not.toHaveBeenCalled();
    } finally {
      process.env.S3_BUCKET_NAME_RELEASES = 'test-release-bucket';
    }
  });

  it.each([
    ['S3_ACCESS_KEY_ID_RELEASES', 'S3_ACCESS_KEY_ID'],
    ['S3_SECRET_ACCESS_KEY_RELEASES', 'S3_SECRET_ACCESS_KEY'],
    ['S3_ACCESS_KEY_ID_RELEASES', 'S3_ACCESS_KEY_ID_MEDIA'],
    ['S3_SECRET_ACCESS_KEY_RELEASES', 'S3_SECRET_ACCESS_KEY_MEDIA'],
  ] as const)('rejects release credentials reused from %s', async (releaseKey, existingKey) => {
    const previous = process.env[releaseKey];
    process.env[releaseKey] = process.env[existingKey];
    try {
      await expect(service.getLatestAndroidApk()).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(send).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env[releaseKey];
      else process.env[releaseKey] = previous;
    }
  });

  it('returns null when the stable latest release object is not present', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('missing'), {
      $metadata: { httpStatusCode: 404 },
    }));

    await expect(service.getLatestAndroidApk()).resolves.toBeNull();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      input: { Bucket: 'test-release-bucket', Key: 'android/ekusa-latest.apk' },
    }));
  });
});
