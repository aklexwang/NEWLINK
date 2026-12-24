import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import {
  BANNER_MAX_BYTES,
  BANNER_UPLOAD_MAX_BYTES,
  BANNER_WIDTH,
  sniffImageMime,
} from './ad-banner.logic';

/** 1MB 안에 들어올 때까지 낮춰 보는 화질 */
const WEBP_QUALITIES = [80, 65, 50, 38, 28] as const;

/**
 * 배너 그림 손질 (12/24 사장님 요청).
 * 움직이는 GIF·WebP 는 움직임을 살린 채 가로 1200 으로 줄이고,
 * 움직이는 WebP 로 바꿔 1MB 안에 맞춘다. 안 움직이는 그림은 올린 그대로 쓴다.
 */
@Injectable()
export class BannerImageService {
  private readonly logger = new Logger(BannerImageService.name);

  async prepare(
    buffer: Buffer | undefined,
  ): Promise<{ mime: string; data: Buffer } | null> {
    if (!buffer?.length) return null;
    if (buffer.length > BANNER_UPLOAD_MAX_BYTES)
      throw new BadRequestException('이미지는 8MB 이하로 올려 주세요.');
    const mime = sniffImageMime(buffer);
    if (!mime)
      throw new BadRequestException(
        'JPG·PNG·WebP·GIF 이미지만 올릴 수 있어요.',
      );

    const frames = await this.frameCount(buffer);
    // 안 움직이는 그림: 지금처럼 올린 그대로 (1MB 넘으면 안내)
    if (frames <= 1) {
      if (buffer.length > BANNER_MAX_BYTES)
        throw new BadRequestException('이미지는 1MB 이하로 올려 주세요.');
      return { mime, data: buffer };
    }
    return this.shrinkAnimated(buffer, frames);
  }

  private async frameCount(buffer: Buffer): Promise<number> {
    try {
      const meta = await sharp(buffer, { animated: true }).metadata();
      return meta.pages ?? 1;
    } catch {
      return 1;
    }
  }

  private async shrinkAnimated(
    buffer: Buffer,
    frames: number,
  ): Promise<{ mime: string; data: Buffer }> {
    let best: Buffer | null = null;
    for (const quality of WEBP_QUALITIES) {
      const out = await sharp(buffer, { animated: true })
        .resize({ width: BANNER_WIDTH, withoutEnlargement: true })
        .webp({ quality, effort: 4 })
        .toBuffer();
      best = out;
      if (out.length <= BANNER_MAX_BYTES) {
        this.logger.log(
          `움직이는 배너 ${frames}장 → ${Math.round(out.length / 1024)}KB (화질 ${quality})`,
        );
        return { mime: 'image/webp', data: out };
      }
    }
    throw new BadRequestException(
      `움직임이 너무 길어요(${frames}장). 더 짧게 만들거나 크기를 줄여서 올려 주세요.`,
    );
  }
}
