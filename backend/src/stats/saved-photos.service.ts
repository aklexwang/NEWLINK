import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { LessThan, Repository } from 'typeorm';
import { isAllowedAvatarDownloadHost } from '../channels/telegram-avatar.logic';
import { SavedPostPhoto } from './saved-post-photo.entity';
import { ProtectedPostService } from './protected-post.service';

/** 작게 줄이는 크기: 가로 640px, JPEG 품질 70 (장당 보통 30~60KB) */
const MAX_WIDTH = 640;
const JPEG_QUALITY = 70;
/** 오래된 것부터 지우기: 60일 지난 것, 방마다 최근 300장, 전체 400MB 넘으면 오래된 것부터 */
const KEEP_DAYS = 60;
const KEEP_PER_ROOM = 300;
const KEEP_TOTAL_BYTES = 400 * 1024 * 1024;
const PHOTOS_PER_POST = 4;

export const SAVED_PHOTO_PREFIX = '/api/media/saved-photo/';

/**
 * 고른 방 게시글 사진 저장 (12/17 사장님 결정). 어드민이 "사진 저장"을 켠 방(운영자와 협의된 방)만.
 * 텔레그램에서 방이 없어져도 피드에 사진을 보여 주려고, 처음 볼 때 작게 줄여서 우리 DB 에 둔다. 영상은 저장 안 함.
 */
@Injectable()
export class SavedPhotosService {
  private readonly logger = new Logger(SavedPhotosService.name);
  private readonly inflight = new Map<string, Promise<string[] | null>>();

  constructor(
    @InjectRepository(SavedPostPhoto)
    private readonly repo: Repository<SavedPostPhoto>,
    private readonly protectedPosts: ProtectedPostService,
  ) {}

  /** 이미 저장된 사진 주소들 (없으면 빈 배열) */
  async list(channelId: string, messageId: number): Promise<string[]> {
    const rows = await this.repo
      .find({
        where: { channelId, messageId },
        order: { idx: 'ASC' },
        select: ['id', 'idx'],
      })
      .catch(() => [] as SavedPostPhoto[]);
    return rows.map((r) => `${SAVED_PHOTO_PREFIX}${r.id}`);
  }

  /** 글 사진을 저장해 두고 우리 주소로 돌려준다. 이미 있으면 있는 것. 하나도 못 받으면 null */
  ensure(
    channelId: string,
    messageId: number,
    images: string[],
  ): Promise<string[] | null> {
    const key = `${channelId}/${messageId}`;
    let job = this.inflight.get(key);
    if (!job) {
      job = this.ensureInner(channelId, messageId, images).finally(() =>
        this.inflight.delete(key),
      );
      this.inflight.set(key, job);
    }
    return job;
  }

  private async ensureInner(
    channelId: string,
    messageId: number,
    images: string[],
  ): Promise<string[] | null> {
    const have = await this.list(channelId, messageId);
    if (have.length > 0) return have;
    const out: string[] = [];
    let idx = 0;
    for (const src of images.slice(0, PHOTOS_PER_POST)) {
      const raw = await this.download(src);
      if (!raw) continue;
      const small = await this.shrink(raw);
      if (!small) continue;
      const id = randomUUID();
      try {
        await this.repo.insert({
          id,
          channelId,
          messageId,
          idx,
          mime: 'image/jpeg',
          bytes: small.length,
          data: small,
          createdAt: new Date(),
        });
        out.push(`${SAVED_PHOTO_PREFIX}${id}`);
        idx += 1;
      } catch (error) {
        this.logger.warn(
          `사진 저장 실패 ${channelId}/${messageId}: ${String(error)}`,
        );
      }
    }
    return out.length ? out : null;
  }

  async file(id: string): Promise<Buffer | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const row = await this.repo
      .createQueryBuilder('p')
      .addSelect('p.data')
      .where('p.id = :id', { id })
      .getOne()
      .catch(() => null);
    return row?.data ? Buffer.from(row.data) : null;
  }

  private async download(src: string): Promise<Buffer | null> {
    try {
      if (src.startsWith('/api/media/feed-protected/'))
        return await this.protectedPosts.file(src.split('/').pop() ?? '');
      if (src.startsWith(SAVED_PHOTO_PREFIX)) return null;
      const url = new URL(src);
      if (
        url.protocol !== 'https:' ||
        !isAllowedAvatarDownloadHost(url.hostname)
      )
        return null;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'image/*',
        },
        signal: AbortSignal.timeout(15_000),
      });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/')) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 32 && buf.length <= 8 * 1024 * 1024 ? buf : null;
    } catch {
      return null;
    }
  }

  private async shrink(raw: Buffer): Promise<Buffer | null> {
    try {
      const sharp = (await import('sharp')).default;
      return await sharp(raw, { failOn: 'none' })
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
        .toBuffer();
    } catch (error) {
      this.logger.warn(`사진 줄이기 실패: ${String(error)}`);
      return null;
    }
  }

  /** 매일 새벽: 오래된 사진부터 지우기 */
  @Cron('20 5 * * *', { timeZone: 'Asia/Seoul' })
  async prune(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
      await this.repo.delete({ createdAt: LessThan(cutoff) });
      // 방마다 최근 KEEP_PER_ROOM 장만
      await this.repo.query(
        `DELETE FROM saved_post_photos WHERE id IN (
           SELECT id FROM (
             SELECT id, ROW_NUMBER() OVER (PARTITION BY channel_id ORDER BY created_at DESC) AS rn
               FROM saved_post_photos) t
           WHERE t.rn > $1)`,
        [KEEP_PER_ROOM],
      );
      // 전체 용량이 넘으면 오래된 것부터
      const [{ total }] = (await this.repo.query(
        `SELECT COALESCE(SUM(bytes),0)::bigint AS total FROM saved_post_photos`,
      )) as Array<{ total: string }>;
      let over = Number(total) - KEEP_TOTAL_BYTES;
      while (over > 0) {
        const old = (await this.repo.query(
          `SELECT id, bytes FROM saved_post_photos ORDER BY created_at ASC LIMIT 200`,
        )) as Array<{ id: string; bytes: number }>;
        if (!old.length) break;
        const ids: string[] = [];
        for (const r of old) {
          if (over <= 0) break;
          ids.push(r.id);
          over -= Number(r.bytes);
        }
        await this.repo.delete(ids);
      }
    } catch (error) {
      this.logger.warn(`사진 정리 실패: ${String(error)}`);
    }
  }

  /** 어드민 표시용: 방별 저장 장수·용량 */
  async usage(channelId?: string) {
    const rows = (await this.repo.query(
      channelId
        ? `SELECT COUNT(*)::int AS n, COALESCE(SUM(bytes),0)::bigint AS bytes FROM saved_post_photos WHERE channel_id = $1`
        : `SELECT COUNT(*)::int AS n, COALESCE(SUM(bytes),0)::bigint AS bytes FROM saved_post_photos`,
      channelId ? [channelId] : [],
    )) as Array<{ n: number; bytes: string }>;
    return {
      photos: Number(rows[0]?.n ?? 0),
      bytes: Number(rows[0]?.bytes ?? 0),
    };
  }
}
