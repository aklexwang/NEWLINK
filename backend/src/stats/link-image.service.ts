import { Injectable, Logger } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { lookup } from 'dns/promises';
import { isPrivateAddress } from './link-preview.logic';

const TIMEOUT_MS = 7000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const CACHE_TOTAL = 48 * 1024 * 1024;
const HIT_MS = 24 * 3_600_000;
const MISS_MS = 10 * 60_000;

type Img = { data: Buffer; mime: string };

/**
 * 기사 미리보기 사진을 우리 서버가 대신 받아서 보여 준다 (12/16).
 * 루리웹처럼 다른 사이트에서 바로 부르면 막는 곳(깨진 그림)이 있어서.
 * - 우리 서버가 서명한 주소만 받는다 (아무 주소나 대신 받아 주는 통로가 되지 않게)
 * - 공개 웹 주소만 (내부망 막음), 그림 파일만, 3MB 까지
 */
@Injectable()
export class LinkImageService {
  private readonly logger = new Logger(LinkImageService.name);
  /** 서버가 켜질 때마다 새로 만드는 서명 열쇠 (어디에도 저장 안 함) */
  private readonly key = randomBytes(32);
  private readonly cache = new Map<string, { at: number; img: Img | null }>();
  private cacheBytes = 0;
  private readonly inflight = new Map<string, Promise<Img | null>>();

  private sig(url: string): string {
    return createHmac('sha256', this.key)
      .update(url)
      .digest('base64url')
      .slice(0, 22);
  }

  /** 회원 화면에 줄 주소: /api/media/link-image?u=…&s=… */
  proxied(url: string | null | undefined): string {
    if (!url || !/^https:\/\//i.test(url)) return url ?? '';
    return `/api/media/link-image?u=${encodeURIComponent(url)}&s=${this.sig(url)}`;
  }

  verify(url: string, s: string): boolean {
    const want = Buffer.from(this.sig(url));
    const got = Buffer.from(String(s ?? ''));
    return want.length === got.length && timingSafeEqual(want, got);
  }

  async get(url: string): Promise<Img | null> {
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < (hit.img ? HIT_MS : MISS_MS))
      return hit.img;
    let job = this.inflight.get(url);
    if (!job) {
      job = this.fetchImage(url)
        .catch((e) => {
          this.logger.debug(
            `link image ${url.slice(0, 80)}: ${(e as Error).message}`,
          );
          return null;
        })
        .then((img) => {
          this.put(url, img);
          return img;
        })
        .finally(() => this.inflight.delete(url));
      this.inflight.set(url, job);
    }
    return job;
  }

  private put(url: string, img: Img | null) {
    const old = this.cache.get(url);
    if (old?.img) this.cacheBytes -= old.img.data.length;
    this.cache.delete(url);
    this.cache.set(url, { at: Date.now(), img });
    if (img) this.cacheBytes += img.data.length;
    while (this.cacheBytes > CACHE_TOTAL || this.cache.size > 2000) {
      const first = this.cache.keys().next().value as string | undefined;
      if (first === undefined) break;
      const v = this.cache.get(first);
      if (v?.img) this.cacheBytes -= v.img.data.length;
      this.cache.delete(first);
    }
  }

  private async assertPublic(u: URL) {
    if (!/^https?:$/.test(u.protocol)) throw new Error('bad protocol');
    if (u.port && !['80', '443'].includes(u.port)) throw new Error('bad port');
    const addrs = await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address)))
      throw new Error('private address');
  }

  private async fetchImage(start: string): Promise<Img | null> {
    let url = new URL(start);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await this.assertPublic(url);
      const res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
          // 많은 사이트가 "자기 사이트에서 부른 것"만 허용해서, 그 사이트 주소를 출처로 보낸다
          Referer: `${url.protocol}//${url.host}/`,
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        url = new URL(loc, url);
        continue;
      }
      if (!res.ok) throw new Error(`status ${res.status}`);
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!type.startsWith('image/') || type.includes('svg'))
        throw new Error(`type ${type}`);
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > MAX_BYTES) throw new Error('too big');
      const reader = res.body?.getReader();
      if (!reader) return null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        size += value.length;
        if (size > MAX_BYTES) {
          void reader.cancel().catch(() => undefined);
          throw new Error('too big');
        }
        chunks.push(value);
      }
      if (!size) return null;
      return { data: Buffer.concat(chunks), mime: type.split(';')[0] };
    }
    return null;
  }
}
