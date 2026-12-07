import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ImageStorageService } from './image-storage.service';

@Controller('media')
export class MediaController {
  constructor(private readonly images: ImageStorageService) {}

  @Get(':kind/:filename')
  async read(
    @Param('kind') kind: string,
    @Param('filename') filename: string,
    @Res() response: Response,
  ) {
    const image = await this.images.readImage(kind, filename);
    response
      .set({
        'Content-Type': image.contentType,
        'Content-Length': image.body.length.toString(),
        'Cache-Control':
          kind === 'social'
            ? 'no-store'
            : 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      })
      .send(image.body);
  }
}
