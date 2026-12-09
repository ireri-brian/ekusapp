import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import type { Express } from 'express';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const IMAGE_TYPES = {
  jpeg: { mimeType: 'image/jpeg', extension: 'jpg' },
  png: { mimeType: 'image/png', extension: 'png' },
  webp: { mimeType: 'image/webp', extension: 'webp' },
} as const;
const IMAGE_KINDS = ['avatars', 'announcements', 'branding', 'events', 'social'] as const;
type StorageTarget = 'essential' | 'social';

export type ImageKind = (typeof IMAGE_KINDS)[number];

type StoredImage = { url: string };
export type StoredMessageImage = {
  objectKey: string;
  mimeType: string;
  sizeBytes: number;
};

function inspectImage(buffer: Buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) return IMAGE_TYPES.png;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return IMAGE_TYPES.jpeg;
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return IMAGE_TYPES.webp;
  throw new BadRequestException('Upload a valid JPEG, PNG, or WebP image.');
}

@Injectable()
export class ImageStorageService {
  private readonly clients: Partial<Record<StorageTarget, S3Client>> = {};

  async storeImage(kind: ImageKind, file: Express.Multer.File): Promise<StoredImage> {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an image to upload.');
    if (file.size > MAX_IMAGE_SIZE) throw new BadRequestException('Images must be 5 MB or smaller.');
    const format = inspectImage(file.buffer);
    const key = `${kind}/${randomUUID()}.${format.extension}`;
    const { client, bucket } = this.storage(kind);

    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: file.buffer,
      ContentLength: file.buffer.length,
      ContentType: format.mimeType,
      CacheControl: 'public, max-age=31536000, immutable',
    }));

    return { url: `/api/v1/media/${key}` };
  }

  async storeMessageImage(file: Express.Multer.File): Promise<StoredMessageImage> {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an image to upload.');
    if (file.size > MAX_IMAGE_SIZE || file.buffer.length > MAX_IMAGE_SIZE) {
      throw new BadRequestException('Images must be 5 MB or smaller.');
    }
    const format = inspectImage(file.buffer);
    if (file.mimetype !== format.mimeType) {
      throw new BadRequestException('The image content does not match its file type.');
    }
    const objectKey = `messages/${randomUUID()}.${format.extension}`;
    const { client, bucket } = this.storage('social');
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: file.buffer,
      ContentLength: file.buffer.length,
      ContentType: format.mimeType,
      CacheControl: 'private, no-store',
    }));
    return { objectKey, mimeType: format.mimeType, sizeBytes: file.buffer.length };
  }

  async readMessageImage(objectKey: string) {
    if (!/^messages\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(objectKey)) {
      throw new NotFoundException('Message image not found.');
    }
    const { client, bucket } = this.storage('social');
    try {
      const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }));
      if (!object.Body) throw new NotFoundException('Message image not found.');
      const filename = objectKey.slice('messages/'.length);
      return {
        body: Buffer.from(await object.Body.transformToByteArray()),
        contentType: object.ContentType || this.contentTypeFromFilename(filename),
      };
    } catch (issue) {
      if (issue instanceof NotFoundException) throw issue;
      if (typeof issue === 'object' && issue !== null && '$metadata' in issue) {
        const statusCode = (issue as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (statusCode === 404) throw new NotFoundException('Message image not found.');
      }
      throw issue;
    }
  }

  async deleteMessageImage(objectKey: string) {
    if (!/^messages\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(objectKey)) {
      throw new BadRequestException('The message image key is invalid.');
    }
    const { client, bucket } = this.storage('social');
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
  }

  async readImage(kind: string, filename: string) {
    if (!this.isImageKind(kind) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(filename)) {
      throw new NotFoundException('Image not found.');
    }

    const { client, bucket } = this.storage(kind);
    const key = `${kind}/${filename}`;
    try {
      const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!object.Body) throw new NotFoundException('Image not found.');
      return {
        body: Buffer.from(await object.Body.transformToByteArray()),
        contentType: object.ContentType || this.contentTypeFromFilename(filename),
      };
    } catch (issue) {
      if (issue instanceof NotFoundException) throw issue;
      if (typeof issue === 'object' && issue !== null && '$metadata' in issue) {
        const statusCode = (issue as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (statusCode === 404) throw new NotFoundException('Image not found.');
      }
      throw issue;
    }
  }

  async deleteSocialImage(imageUrl: string) {
    const key = imageUrl.replace(/^\/api\/v1\/media\//, '');
    if (!/^social\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key)) {
      throw new BadRequestException('The social image URL is invalid.');
    }
    const { client, bucket } = this.storage('social');
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  private contentTypeFromFilename(filename: string) {
    if (filename.endsWith('.png')) return IMAGE_TYPES.png.mimeType;
    if (filename.endsWith('.webp')) return IMAGE_TYPES.webp.mimeType;
    return IMAGE_TYPES.jpeg.mimeType;
  }

  private isImageKind(kind: string): kind is ImageKind {
    return (IMAGE_KINDS as readonly string[]).includes(kind);
  }

  private storage(kind: ImageKind) {
    const target: StorageTarget = kind === 'social' ? 'social' : 'essential';
    const config = target === 'social'
      ? {
          bucket: process.env.S3_BUCKET_NAME_MEDIA?.trim(),
          accessKeyId: process.env.S3_ACCESS_KEY_ID_MEDIA?.trim(),
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY_MEDIA?.trim(),
          region: process.env.S3_REGION_MEDIA?.trim(),
          endpoint: process.env.S3_ENDPOINT_MEDIA?.trim(),
        }
      : {
          bucket: process.env.S3_BUCKET_NAME?.trim(),
          accessKeyId: process.env.S3_ACCESS_KEY_ID?.trim(),
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim(),
          region: process.env.S3_REGION?.trim(),
          endpoint: process.env.S3_ENDPOINT?.trim(),
        };
    const { bucket, accessKeyId, secretAccessKey, region, endpoint } = config;
    if (!bucket || !accessKeyId || !secretAccessKey || !region || !endpoint) {
      throw new ServiceUnavailableException(
        `${target === 'social' ? 'Social media' : 'Essential image'} storage is not configured. Contact the system administrator.`,
      );
    }

    if (
      target === 'social' &&
      (
        bucket === process.env.S3_BUCKET_NAME?.trim() ||
        bucket === process.env.S3_BUCKET_NAME_RELEASES?.trim() ||
        accessKeyId === process.env.S3_ACCESS_KEY_ID?.trim() ||
        secretAccessKey === process.env.S3_SECRET_ACCESS_KEY?.trim() ||
        accessKeyId === process.env.S3_ACCESS_KEY_ID_RELEASES?.trim() ||
        secretAccessKey === process.env.S3_SECRET_ACCESS_KEY_RELEASES?.trim()
      )
    ) {
      throw new ServiceUnavailableException('Social media storage must use its own bucket and credentials.');
    }

    let client = this.clients[target];
    if (!client) {
      client = new S3Client({
        region,
        endpoint,
        forcePathStyle: target === 'essential',
        credentials: { accessKeyId, secretAccessKey },
      });
      this.clients[target] = client;
    }
    return { client, bucket };
  }
}
