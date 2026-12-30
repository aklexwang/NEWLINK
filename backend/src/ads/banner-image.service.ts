import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import {
  BANNER_MAX_BYTES,
  BANNER_UPLOAD_MAX_BYTES,
  BANNER_WIDTH,
  sniffImageMime,
} from './ad-banner.logic';
import { BannerVideoService } from './banner-video.service';

/** 1MB 안에 들어올 때까지 낮춰 보는 화질 */
const WEBP_QUALITIES = [80, 65, 50, 38, 28] as const;
/** 장수가 이보다 많으면 WebP 로 줄이는 건 오래 걸려서 바로 mp4 로 바꾼다 */
const ANIMATED_MAX_FRAMES = 150;

/**
 * 배너 그림 손질 (12/24 사장님 요청, 12/28 영상·무거운 GIF 추가).
 * - 안 움직이는 그림: 1MB 가 넘으면 가로 1200 WebP 로 자동으로 줄인다.
 * - 움직이는 GIF·WebP: 움직임을 살린 채 줄이고, 그래도 1MB 가 넘으면 mp4 로 바꾼다.
 * - 영상(mp4): 1200x400 으로 잘라 맞추고 소리를 없애 2MB 안에 맞춘다.
 */
@Injectable()
export class BannerImageService {
  private readonly logger = new Logger(BannerImageService.name);

  constructor(private readonly video: BannerVideoService) {}

  /**
   * 영상 배너의 첫 장면 사진 (12/30). 사진 배너면 만들 것이 없어 null.
   * 영상이 돌지 않는 곳(텔레그램 PC 앱)에서 이 사진을 대신 깔아 준다.
   */
  async poster(mime: string, data: Buffer) {
    if (!mime.startsWith('video/')) return null;
    return this.video.poster(data);
  }

  async prepare(
    buffer: Buffer | undefined,
  ): Promise<{ mime: string; data: Buffer } | null> {
    if (!buffer?.length) return null;
    if (buffer.length > BANNER_UPLOAD_MAX_BYTES)
      throw new BadRequestException('파일은 80MB 이하로 올려 주세요.');
    const mime = sniffImageMime(buffer);
    if (!mime)
      throw new BadRequestException(
        'JPG·PNG·WebP·GIF 그림이나 mp4 영상만 올릴 수 있어요.',
      );

    if (mime === 'video/mp4') return this.video.prepare(buffer);

    const frames = await this.frameCount(buffer);
    if (frames <= 1) return this.shrinkStill(buffer, mime);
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

  /** 안 움직이는 그림: 1MB 가 넘으면 자동으로 줄인다(예전엔 안내만 했음) */
  private async shrinkStill(
    buffer: Buffer,
    mime: string,
  ): Promise<{ mime: string; data: Buffer }> {
    if (buffer.length <= BANNER_MAX_BYTES) return { mime, data: buffer };
    for (const quality of WEBP_QUALITIES) {
      const out = await sharp(buffer)
        .resize({ width: BANNER_WIDTH, withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      if (out.length <= BANNER_MAX_BYTES) {
        this.logger.log(
          `배너 그림 ${Math.round(buffer.length / 1024)}KB → ${Math.round(out.length / 1024)}KB (화질 ${quality})`,
        );
        return { mime: 'image/webp', data: out };
      }
    }
    throw new BadRequestException(
      '그림을 줄여도 1MB 가 넘어요. 더 작은 그림으로 올려 주세요.',
    );
  }

  /**
   * 움직이는 그림: 가로·화질을 차례로 낮추며 1MB 를 맞춘다.
   * 그래도 안 되면(길거나 장수가 많은 GIF) mp4 로 바꿔서 올린다.
   */
  private async shrinkAnimated(
    buffer: Buffer,
    frames: number,
  ): Promise<{ mime: string; data: Buffer }> {
    if (frames <= ANIMATED_MAX_FRAMES) {
      for (const quality of WEBP_QUALITIES) {
        const out = await sharp(buffer, { animated: true })
          .resize({ width: BANNER_WIDTH, withoutEnlargement: true })
          .webp({ quality, effort: 4 })
          .toBuffer();
        if (out.length <= BANNER_MAX_BYTES) {
          this.logger.log(
            `움직이는 배너 ${frames}장 → ${Math.round(out.length / 1024)}KB (화질 ${quality})`,
          );
          return { mime: 'image/webp', data: out };
        }
      }
    }
    this.logger.log(`움직이는 배너 ${frames}장 — 너무 무거워서 mp4 로 바꿈`);
    return this.video.prepare(buffer);
  }
}
