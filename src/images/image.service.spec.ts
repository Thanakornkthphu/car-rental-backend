import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ImageService, MAX_IMAGE_BYTES } from './image.service';

describe('ImageService validation', () => {
  const service = new ImageService({ get: () => undefined } as unknown as ConfigService);
  it('rejects missing files', async () => {
    await expect(service.upload(undefined, 'cars')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rejects files larger than the limit', async () => {
    await expect(service.upload({ buffer: Buffer.from('x'), mimetype: 'image/png', size: MAX_IMAGE_BYTES + 1 }, 'cars')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rejects forged image MIME types', async () => {
    await expect(service.upload({ buffer: Buffer.from('not a PNG'), mimetype: 'image/png', size: 9 }, 'cars')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('returns a service error when image storage is not configured', async () => {
    await expect(service.upload({ buffer: Buffer.from([0xff, 0xd8, 0xff]), mimetype: 'image/jpeg', size: 3 }, 'avatars')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
