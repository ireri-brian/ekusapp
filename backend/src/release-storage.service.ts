import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { Express } from 'express';

const MAX_APK_SIZE = 200 * 1024 * 1024;
const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';
const LATEST_APK_KEY = 'android/ekusa-latest.apk';

export type AndroidRelease = {
  downloadUrl: string;
  fileName: string;
  sizeBytes: number;
  updatedAt: string;
};

@Injectable()
export class ReleaseStorageService {
  private client?: S3Client;

  async storeLatestAndroidApk(file: Express.Multer.File): Promise<AndroidRelease> {
    this.validateApk(file);
    const storage = this.storage();

    await storage.client.send(new PutObjectCommand({
      Bucket: storage.bucket,
      Key: LATEST_APK_KEY,
      Body: file.buffer,
      ContentLength: file.buffer.length,
      ContentType: APK_CONTENT_TYPE,
      ContentDisposition: 'attachment; filename="ekusa-latest.apk"',
      CacheControl: 'no-cache, no-store, must-revalidate',
    }));

    return {
      downloadUrl: this.downloadUrl(storage.publicBaseUrl),
      fileName: 'ekusa-latest.apk',
      sizeBytes: file.buffer.length,
      updatedAt: new Date().toISOString(),
    };
  }

  async getLatestAndroidApk(): Promise<AndroidRelease | null> {
    const storage = this.storage();
    try {
      const object = await storage.client.send(new HeadObjectCommand({
        Bucket: storage.bucket,
        Key: LATEST_APK_KEY,
      }));
      if (!object.LastModified || object.ContentLength === undefined) {
        throw new ServiceUnavailableException('The latest Android release is missing storage metadata.');
      }

      return {
        downloadUrl: this.downloadUrl(storage.publicBaseUrl),
        fileName: 'ekusa-latest.apk',
        sizeBytes: object.ContentLength,
        updatedAt: object.LastModified.toISOString(),
      };
    } catch (issue) {
      if (issue instanceof ServiceUnavailableException) throw issue;
      if (typeof issue === 'object' && issue !== null && '$metadata' in issue) {
        const statusCode = (issue as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (statusCode === 404) return null;
      }
      if (
        typeof issue === 'object' &&
        issue !== null &&
        'name' in issue &&
        ['NotFound', 'NoSuchKey'].includes(String((issue as { name: unknown }).name))
      ) return null;
      throw issue;
    }
  }

  private validateApk(file: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose an APK file to upload.');
    if (file.size > MAX_APK_SIZE || file.buffer.length > MAX_APK_SIZE) {
      throw new BadRequestException('Android APK files must be 200 MB or smaller.');
    }
    if (
      !file.originalname.toLowerCase().endsWith('.apk') ||
      !['application/vnd.android.package-archive', 'application/octet-stream'].includes(file.mimetype) ||
      file.buffer.length < 4 ||
      !file.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) ||
      !file.buffer.includes(Buffer.from('AndroidManifest.xml'))
    ) {
      throw new BadRequestException('Upload a valid Android APK file.');
    }
  }

  private downloadUrl(publicBaseUrl: string) {
    return `${publicBaseUrl.replace(/\/+$/, '')}/${LATEST_APK_KEY}`;
  }

  private storage() {
    const bucket = process.env.S3_BUCKET_NAME_RELEASES?.trim();
    const accessKeyId = process.env.S3_ACCESS_KEY_ID_RELEASES?.trim();
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY_RELEASES?.trim();
    const region = process.env.S3_REGION_RELEASES?.trim();
    const endpoint = process.env.S3_ENDPOINT_RELEASES?.trim();
    const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL_RELEASES?.trim();

    if (!bucket || !accessKeyId || !secretAccessKey || !region || !endpoint || !publicBaseUrl) {
      throw new ServiceUnavailableException(
        'Android release storage is not configured. Contact the system administrator.',
      );
    }
    if (
      bucket === process.env.S3_BUCKET_NAME?.trim() ||
      bucket === process.env.S3_BUCKET_NAME_MEDIA?.trim()
    ) {
      throw new ServiceUnavailableException(
        'Android releases must use a bucket separate from essential images and social media.',
      );
    }
    if (
      accessKeyId === process.env.S3_ACCESS_KEY_ID?.trim() ||
      secretAccessKey === process.env.S3_SECRET_ACCESS_KEY?.trim() ||
      accessKeyId === process.env.S3_ACCESS_KEY_ID_MEDIA?.trim() ||
      secretAccessKey === process.env.S3_SECRET_ACCESS_KEY_MEDIA?.trim()
    ) {
      throw new ServiceUnavailableException(
        'Android releases must use credentials separate from essential images and social media.',
      );
    }

    let publicUrl: URL;
    try {
      publicUrl = new URL(publicBaseUrl);
    } catch {
      throw new ServiceUnavailableException('Android release public URL is not configured correctly.');
    }
    if (publicUrl.protocol !== 'https:' || publicUrl.search || publicUrl.hash) {
      throw new ServiceUnavailableException('Android release public URL must be an HTTPS bucket URL.');
    }

    if (!this.client) {
      this.client = new S3Client({
        region,
        endpoint,
        forcePathStyle: false,
        credentials: { accessKeyId, secretAccessKey },
      });
    }
    return { client: this.client, bucket, publicBaseUrl: publicUrl.toString().replace(/\/+$/, '') };
  }
}
