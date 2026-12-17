import { Injectable, Logger } from '@nestjs/common';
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

@Injectable()
export class TelegramAvatarService {
  private readonly logger = new Logger(TelegramAvatarService.name);
  private readonly cache = new Map<string, CachedAvatar>();

  /** 수집 계정으로 사진을 읽다가 실패한 링크: 한 시간 동안 다시 묻지 않는다 */
  private readonly mtprotoMiss = new Map<string, number>();

  constructor(
    private readonly telegramPreviewService: TelegramPreviewService,
    private readonly moduleRef?: ModuleRef,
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

    const sourceUrl = await this.resolveSourceUrl(parsed.link);
    const downloaded = sourceUrl ? await this.downloadImage(sourceUrl) : null;
    if (downloaded) {
      this.putCache(cacheKey, downloaded);
      return downloaded;
    }

    // 텔레그램 웹 미리보기가 막힌 방 (12/17): 수집 계정으로 방 사진만 읽기 (하루 넉넉히 둠)
    const viaAccount = await this.fetchViaCollector(parsed.link, cacheKey);
    if (viaAccount) this.putCache(cacheKey, viaAccount, 24 * 60 * 60 * 1000);
    return viaAccount;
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
