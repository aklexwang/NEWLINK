import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  BANNER_HEIGHT,
  BANNER_VIDEO_MAX_BYTES,
  BANNER_WIDTH,
} from './ad-banner.logic';

const run = promisify(execFile);

/** 영상 배너로 쓸 수 있는 최대 길이(초) */
const MAX_SECONDS = 15;
/** 2MB 안에 들어올 때까지 낮춰 보는 설정: [화질(crf), 초당장수, 가로] */
const STEPS: ReadonlyArray<[number, number, number]> = [
  [26, 24, BANNER_WIDTH],
  [30, 24, BANNER_WIDTH],
  [32, 20, BANNER_WIDTH],
  [34, 18, 900],
  [36, 15, 720],
];

/**
 * 영상 배너 손질 (12/28 사장님 요청).
 * 사장님이 올린 영상을 그대로 쓰지 않고, 1200x400 으로 잘라 맞추고
 * 소리를 없앤 뒤 2MB 안에 들어오게 다시 만든다. 15초가 넘으면 앞 15초만 쓴다.
 */
@Injectable()
export class BannerVideoService {
  private readonly logger = new Logger(BannerVideoService.name);
  private ffmpegPath: string | null | undefined;

  /** ffmpeg 를 쓸 수 있는지 (없으면 영상 업로드를 막고 안내한다) */
  private resolveFfmpeg(): string | null {
    if (this.ffmpegPath !== undefined) return this.ffmpegPath;
    let found: string | null = null;
    try {
      // 서버에 같이 설치되는 ffmpeg (optionalDependencies)
      const mod: unknown = require('ffmpeg-static');
      if (typeof mod === 'string' && mod) found = mod;
    } catch {
      found = null;
    }
    if (!found && process.env.FFMPEG_PATH) found = process.env.FFMPEG_PATH;
    if (!found) found = 'ffmpeg';
    this.ffmpegPath = found;
    return found;
  }

  /**
   * 영상의 첫 장면을 사진 한 장으로 뽑는다 (12/30).
   * 텔레그램 PC 앱처럼 영상이 돌지 않는 곳에서 이 사진을 대신 깔아 준다.
   * 못 뽑으면 null — 광고 올리는 일 자체는 막지 않는다.
   */
  async poster(buffer: Buffer): Promise<{ mime: string; data: Buffer } | null> {
    const ffmpeg = this.resolveFfmpeg();
    if (!ffmpeg) return null;
    const dir = await mkdtemp(join(tmpdir(), 'banner-poster-'));
    const input = join(dir, 'in');
    const output = join(dir, 'poster.jpg');
    try {
      await writeFile(input, buffer);
      await run(
        ffmpeg,
        [
          '-y',
          '-ss',
          '0.1',
          '-i',
          input,
          '-frames:v',
          '1',
          '-vf',
          `scale=${BANNER_WIDTH}:${BANNER_HEIGHT}:force_original_aspect_ratio=increase,crop=${BANNER_WIDTH}:${BANNER_HEIGHT}`,
          '-q:v',
          '4',
          output,
        ],
        { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
      );
      const data = await readFile(output);
      if (!data.length) return null;
      return { mime: 'image/jpeg', data };
    } catch (err) {
      this.logger.warn(`첫 장면 사진 뽑기 실패: ${String(err)}`);
      return null;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async prepare(buffer: Buffer): Promise<{ mime: string; data: Buffer }> {
    const ffmpeg = this.resolveFfmpeg();
    if (!ffmpeg)
      throw new BadRequestException(
        '지금은 영상을 받을 수 없어요. 사진이나 GIF 로 올려 주세요.',
      );

    const dir = await mkdtemp(join(tmpdir(), 'banner-video-'));
    const input = join(dir, 'in');
    try {
      await writeFile(input, buffer);
      let best: Buffer | null = null;
      for (const [crf, fps, width] of STEPS) {
        const height = Math.round((width * BANNER_HEIGHT) / BANNER_WIDTH);
        const output = join(dir, `out-${crf}.mp4`);
        await run(
          ffmpeg,
          [
            '-y',
            '-i',
            input,
            '-t',
            String(MAX_SECONDS),
            '-an',
            '-vf',
            `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps}`,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            String(crf),
            '-profile:v',
            'main',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            output,
          ],
          { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 },
        );
        const data = await readFile(output);
        best = data;
        if (data.length <= BANNER_VIDEO_MAX_BYTES) {
          this.logger.log(
            `영상 배너 → ${Math.round(data.length / 1024)}KB (화질 ${crf}, ${fps}fps, 가로 ${width})`,
          );
          return { mime: 'video/mp4', data };
        }
      }
      throw new BadRequestException(
        `영상이 너무 길거나 무거워요(${Math.round((best?.length ?? 0) / 1024 / 1024)}MB). 10초 안쪽으로 짧게 잘라서 올려 주세요.`,
      );
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      this.logger.error(`영상 배너 변환 실패: ${String(err)}`);
      throw new BadRequestException(
        '영상을 읽지 못했어요. mp4 파일인지 확인해 주세요.',
      );
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
