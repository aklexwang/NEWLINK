import { Injectable } from '@nestjs/common';
import { lookup } from 'dns/promises';
import {
  isPrivateAddress,
  parseLinkPreviewHtml,
  type LinkPreview,
} from './link-preview.logic';

const HIT_MS = 6 * 60 * 60 * 1000;
const MISS_MS = 60 * 60 * 1000;
const CACHE_MAX = 3000;
const TIMEOUT_MS = 3500;
const MAX_BYTES = 600 * 1024;
const MAX_REDIRECTS = 3;

/**
 * 글 속 기사 링크의 대표 사진·제목 (텔레그램 앱의 링크 미리보기처럼).
 * 공개 웹 주소만 열고(내부망 막음), 앞부분만 읽고, 사진은 저장하지 않는다(주소만).
 */
@Injectable()
export class LinkPreviewService {
  private readonly cache = new Map<
    string,
    { at: number; data: LinkPreview | null }
  >();
  private readonly inflight = new Map<string, Promise<LinkPreview | null>>();

  async get(url: string): Promise<LinkPreview | null> {
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < (hit.data ? HIT_MS : MISS_MS))
      return hit.data;
    let job = this.inflight.get(url);
    if (!job) {
      job = this.load(url)
        .catch(() => null)
        .then((data) => {
          if (this.cache.size >= CACHE_MAX) {
            const oldest = this.cache.keys().next().value as string | undefined;
            if (oldest !== undefined) this.cache.delete(oldest);
          }
          this.cache.set(url, { at: Date.now(), data });
          return data;
        })
        .finally(() => this.inflight.delete(url));
      this.inflight.set(url, job);
    }
    return job;
  }

  private async assertPublic(u: URL) {
    if (!/^https?:$/.test(u.protocol)) throw new Error('bad protocol');
    if (u.port && !['80', '443'].includes(u.port)) throw new Error('bad port');
    const addrs = await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address)))
      throw new Error('private address');
  }

  private async load(start: string): Promise<LinkPreview | null> {
    let url = new URL(start);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await this.assertPublic(url);
      const res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          // 기사 사이트들은 미리보기 봇에게 og 태그를 준다
          'User-Agent': 'TelegramBot (like TwitterBot)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        url = new URL(loc, url);
        continue;
      }
      if (!res.ok) return null;
      if (!(res.headers.get('content-type') ?? '').includes('html'))
        return null;
      const html = await readLimited(res, MAX_BYTES);
      return parseLinkPreviewHtml(html, url.toString());
    }
    return null;
  }
}

async function readLimited(res: Response, max: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.length;
  }
  void reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).toString('utf8');
}
