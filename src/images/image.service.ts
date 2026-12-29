import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export interface UploadedImage { buffer: Buffer; mimetype: string; size: number; }

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);

  constructor(private readonly config: ConfigService) {}

  async upload(file: UploadedImage | undefined, folder: 'avatars' | 'cars'): Promise<string> {
    if (!file?.buffer?.length || file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Choose an image smaller than 5 MB');
    }
    const data = file.buffer;
    const isJpeg = data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    const isPng = data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isWebp = data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
    const mime = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : isWebp ? 'image/webp' : null;
    if (!mime || mime !== file.mimetype) throw new BadRequestException('Choose a JPEG, PNG or WebP image');

    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.config.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET');
    if (!cloudName || !/^[a-zA-Z0-9_-]+$/.test(cloudName) || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('Image uploads are temporarily unavailable');
    }
    const params = { folder: `prompt-drive/${folder}`, public_id: randomUUID(), timestamp: String(Math.floor(Date.now() / 1000)) };
    const signature = createHash('sha1').update(Object.entries(params).map(([key, value]) => `${key}=${value}`).join('&') + apiSecret).digest('hex');
    const body = new FormData();
    for (const [key, value] of Object.entries(params)) body.set(key, value);
    body.set('api_key', apiKey);
    body.set('signature', signature);
    body.set('file', new Blob([new Uint8Array(data)], { type: mime }), 'image');
    let reason = 'network or timeout';
    try {
      const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST', body, signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        reason = `HTTP ${response.status}`;
        const detail = response.headers.get('x-cld-error') ?? await response.text();
        if (/cloud.?name|unknown api key/i.test(detail)) reason += ' (check cloud name and API key)';
        else if (/invalid signature/i.test(detail)) reason += ' (check API secret and signature)';
        else if (/invalid image/i.test(detail)) reason += ' (invalid image)';
        throw new Error('Upload rejected');
      }
      reason = 'invalid response';
      const result = await response.json() as { secure_url?: string };
      reason = 'unexpected secure URL';
      if (!result.secure_url?.startsWith(`https://res.cloudinary.com/${cloudName}/image/upload/`)) throw new Error('Invalid image URL');
      return result.secure_url;
    } catch {
      this.logger.error(`Cloudinary upload failed: ${reason}`);
      throw new ServiceUnavailableException('Unable to upload the image. Please try again.');
    }
  }
}
