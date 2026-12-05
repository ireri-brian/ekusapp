import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import type { Express } from 'express';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const IMAGE_TYPES = {
  jpeg: { mimeType: 'image/jpeg', extension: 'jpg' },
  png: { mimeType: 'image/png', extension: 'png' },
  webp: { mimeType: 'image/webp', extension: 'webp' },
} as const;
const IMAGE_KINDS = ['avatars', 'announcements', 'branding'] as const;

export type ImageKind = (typeof IMAGE_KINDS)[number];

type StoredImage = { url: string };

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
  private client: S3Client | null = null;
  private bucket: string | null = null;

  async storeImage(kind: ImageKind, file: Express.Multer.File): Promise<StoredImage> {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an image to upload.');
    if (file.size > MAX_IMAGE_SIZE) throw new BadRequestException('Images must be 5 MB or smaller.');
    const format = inspectImage(file.buffer);
    const key = `${kind}/${randomUUID()}.${format.extension}`;
    const { client, bucket } = this.storage();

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

  async readImage(kind: string, filename: string) {
    if (!IMAGE_KINDS.includes(kind as ImageKind) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(filename)) {
      throw new NotFoundException('Image not found.');
    }

    const { client, bucket } = this.storage();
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

  private contentTypeFromFilename(filename: string) {
    if (filename.endsWith('.png')) return IMAGE_TYPES.png.mimeType;
    if (filename.endsWith('.webp')) return IMAGE_TYPES.webp.mimeType;
    return IMAGE_TYPES.jpeg.mimeType;
  }

  private storage() {
    const bucket = process.env.S3_BUCKET_NAME?.trim();
    const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
    const region = process.env.S3_REGION?.trim();
    const endpoint = process.env.S3_ENDPOINT?.trim();
    if (!bucket || !accessKeyId || !secretAccessKey || !region || !endpoint) {
      throw new ServiceUnavailableException('Image storage is not configured. Contact the system administrator.');
    }

    if (!this.client) {
      this.client = new S3Client({
        region,
        endpoint,
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
      });
    }
    this.bucket = bucket;
    return { client: this.client, bucket: this.bucket };
  }
}
