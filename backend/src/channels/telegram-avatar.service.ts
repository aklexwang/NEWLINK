import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { AvatarCache } from './avatar-cache.entity';
import { ModuleRef } from '@nestjs/core';
import { MtprotoCollectorService } from '../stats/mtproto-collector.service';
import { TelegramPreviewService } from './telegram-preview.service';
import {
  isAllowedAvatarDownloadHost,
  isTelegramBotFileUrl,
  parseTelegramAvatarPageLink,
} from './telegram-avatar.logic';

type CachedAvatar = {
  buffer: Buffer;
  contentType: string;
  expiresAt: number;
};

const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
/** DB 에 둔 사진은 하루 동안 그대로 쓴다. 지나면 일단 보여 주고 뒤에서 새로 가져온다 */
const STORED_FRESH_MS = 24 * 60 * 60 * 1000;
/** 30일 동안 아무도 안 본 사진은 지운다 */
const STORED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** 텔레그램에서 동시에 가져오는 사진 수 (수십 장이 한꺼번에 몰려 실패하던 문제) */
const MAX_PARALLEL_FETCH = 4;
/** 저장할 때 줄이는 크기 (화면에서는 60px 안팎으로 쓴다) */
const STORED_SIZE_PX = 160;

@Injectable()
export class TelegramAvatarService {
  private readonly logger = new Logger(TelegramAvatarService.name);
  private readonly cache = new Map<string, CachedAvatar>();

  /** 수집 계정으로 사진을 읽다가 실패한 링크: 한 시간 동안 다시 묻지 않는다 */
  private readonly mtprotoMiss = new Map<string, number>();

  /** 같은 사진을 동시에 여러 번 가져오지 않게 */
  private readonly inflight = new Map<
    string,
    Promise<{ buffer: Buffer; contentType: string } | null>
  >();
  private running = 0;
  private readonly waiters: Array<() => void> = [];
  /** 못 가져온 링크: 10분 동안 다시 묻지 않는다 */
  private readonly recentMiss = new Map<string, number>();

  constructor(
    private readonly telegramPreviewService: TelegramPreviewService,
    private readonly moduleRef?: ModuleRef,
    @Optional()
    @InjectRepository(AvatarCache)
    private readonly store?: Repository<AvatarCache>,
  ) {}

  async fetchAvatarImage(params: {
    link?: string;
    username?: string;
  }): Promise<{ buffer: Buffer; contentType: string } | null> {
    const parsed = parseTelegramAvatarPageLink(params.link, params.username);
    if (!parsed.ok) return null;
    const cacheKey = parsed.link.toLowerCase();

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { buffer: cached.buffer, contentType: cached.contentType };
    }

    // DB 에 둔 사진: 하루 안이면 그대로, 지났으면 일단 보여 주고 뒤에서 새로 가져온다
    const stored = await this.readStored(cacheKey);
    if (stored) {
      this.putCache(cacheKey, stored.image);
      if (Date.now() - stored.fetchedAt > STORED_FRESH_MS)
        void this.refresh(parsed.link, cacheKey).catch(() => undefined);
      return stored.image;
    }
    return this.refresh(parsed.link, cacheKey);
  }

  /** 텔레그램에서 새로 가져와 저장 (같은 링크는 한 번만, 동시에 4장까지만) */
  private refresh(
    link: string,
    cacheKey: string,
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const running = this.inflight.get(cacheKey);
    if (running) return running;
    const missAt = this.recentMiss.get(cacheKey);
    if (missAt && Date.now() - missAt < 10 * 60 * 1000)
      return Promise.resolve(null);
    const job = (async () => {
      await this.acquire();
      try {
        const fetched = await this.fetchFresh(link, cacheKey);
        if (!fetched) {
          if (this.recentMiss.size > 2000) this.recentMiss.clear();
          this.recentMiss.set(cacheKey, Date.now());
          return null;
        }
        const small = await this.shrink(fetched);
        this.putCache(cacheKey, small);
        await this.writeStored(cacheKey, small);
        return small;
      } finally {
        this.release();
        this.inflight.delete(cacheKey);
      }
    })();
    this.inflight.set(cacheKey, job);
    return job;
  }

  private acquire(): Promise<void> {
    if (this.running < MAX_PARALLEL_FETCH) {
      this.running += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private release() {
    const next = this.waiters.shift();
    if (next) next();
    else this.running -= 1;
  }

  private async fetchFresh(
    link: string,
    cacheKey: string,
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const sourceUrl = await this.resolveSourceUrl(link);
    const downloaded = sourceUrl ? await this.downloadImage(sourceUrl) : null;
    if (downloaded) return downloaded;
    // 텔레그램 웹 미리보기가 막힌 방 (12/17): 수집 계정으로 방 사진만 읽기
    return this.fetchViaCollector(link, cacheKey);
  }

  /** 작게 줄인다 (실패하면 원본 그대로) */
  private async shrink(image: {
    buffer: Buffer;
    contentType: string;
  }): Promise<{ buffer: Buffer; contentType: string }> {
    try {
      const sharp = (await import('sharp')).default;
      const buffer = await sharp(image.buffer, { failOn: 'none' })
        .rotate()
        .resize(STORED_SIZE_PX, STORED_SIZE_PX, { fit: 'cover' })
        .jpeg({ quality: 80 })
        .toBuffer();
      return { buffer, contentType: 'image/jpeg' };
    } catch {
      return image;
    }
  }

  private async readStored(cacheKey: string): Promise<{
    image: { buffer: Buffer; contentType: string };
    fetchedAt: number;
  } | null> {
    if (!this.store || cacheKey.length > 255) return null;
    try {
      const row = await this.store
        .createQueryBuilder('a')
        .addSelect('a.data')
        .where('a.cacheKey = :k', { k: cacheKey })
        .getOne();
      if (!row?.data?.length) return null;
      // 하루에 한 번만 "봤다" 표시 (쓰기 줄이기)
      if (Date.now() - new Date(row.usedAt).getTime() > STORED_FRESH_MS)
        void this.store
          .update({ cacheKey }, { usedAt: new Date() })
          .catch(() => undefined);
      return {
        image: { buffer: Buffer.from(row.data), contentType: row.mime },
        fetchedAt: new Date(row.fetchedAt).getTime(),
      };
    } catch (error) {
      this.logger.warn(
        `avatar store read failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async writeStored(
    cacheKey: string,
    image: { buffer: Buffer; contentType: string },
  ) {
    // 줄이지 못한 큰 원본은 DB 에 넣지 않는다
    if (!this.store || cacheKey.length > 255 || image.buffer.length > 200_000)
      return;
    try {
      const now = new Date();
      await this.store.upsert(
        {
          cacheKey,
          mime: image.contentType.slice(0, 20),
          bytes: image.buffer.length,
          data: image.buffer,
          fetchedAt: now,
          usedAt: now,
        },
        ['cacheKey'],
      );
    } catch (error) {
      this.logger.warn(
        `avatar store write failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** 30일 동안 아무도 안 본 사진 정리 (매일 새벽 4:20) */
  @Cron('20 4 * * *', { timeZone: 'Asia/Seoul' })
  async pruneStored(): Promise<void> {
    if (!this.store) return;
    try {
      const r = await this.store.delete({
        usedAt: LessThan(new Date(Date.now() - STORED_KEEP_MS)),
      });
      if (r.affected)
        this.logger.log(`오래 안 본 방 사진 ${r.affected}장 정리`);
    } catch {
      /* 다음 날 다시 */
    }
  }

  private async fetchViaCollector(
    link: string,
    key: string,
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const missAt = this.mtprotoMiss.get(key);
    if (missAt && Date.now() - missAt < 60 * 60 * 1000) return null;
    try {
      // stats 모듈의 수집기를 늦게 찾아 쓴다 (모듈끼리 서로 부르지 않게)
      const collector = this.moduleRef?.get(MtprotoCollectorService, {
        strict: false,
      });
      const buf = collector ? await collector.channelPhotoByLink(link) : null;
      if (!buf) {
        this.mtprotoMiss.set(key, Date.now());
        return null;
      }
      return { buffer: buf, contentType: 'image/jpeg' };
    } catch (error) {
      this.mtprotoMiss.set(key, Date.now());
      this.logger.warn(
        `collector avatar failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async resolveSourceUrl(link: string): Promise<string | null> {
    try {
      const preview = await this.telegramPreviewService.fetchPreview(link);
      if (
        preview.avatarUrl &&
        !isTelegramBotFileUrl(preview.avatarUrl) &&
        !/telegram\.org\/img\/t_logo/i.test(preview.avatarUrl)
      ) {
        return preview.avatarUrl;
      }
    } catch (error) {
      this.logger.warn(
        `preview failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const username =
      link.match(/t\.me\/([a-zA-Z0-9_]{4,})/i)?.[1] ||
      link.match(/telegram\.me\/([a-zA-Z0-9_]{4,})/i)?.[1] ||
      null;
    if (
      !username ||
      username === 'joinchat' ||
      username === 's' ||
      username.startsWith('+')
    ) {
      return null;
    }
    return `https://t.me/i/userpic/320/${username}.jpg`;
  }

  private async downloadImage(
    sourceUrl: string,
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    try {
      if (isTelegramBotFileUrl(sourceUrl)) return null;
      const parsed = new URL(sourceUrl);
      if (!isAllowedAvatarDownloadHost(parsed.hostname)) {
        this.logger.warn(`blocked avatar host: ${parsed.hostname}`);
        return null;
      }

      const res = await fetch(sourceUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });

      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.startsWith('image/')) {
        return null;
      }

      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length < 32 || buffer.length > 5 * 1024 * 1024) {
        return null;
      }

      return {
        buffer,
        contentType: contentType.split(';')[0].trim() || 'image/jpeg',
      };
    } catch (error) {
      this.logger.warn(
        `download failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private putCache(
    key: string,
    value: { buffer: Buffer; contentType: string },
    ttlMs = CACHE_TTL_MS,
  ) {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const first = this.cache.keys().next().value as string | undefined;
      if (first) this.cache.delete(first);
    }
    this.cache.set(key, { ...value, expiresAt: Date.now() + ttlMs });
  }
}
