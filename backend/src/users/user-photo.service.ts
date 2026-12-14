import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type Photo = { data: Buffer; mime: string };
type Cached = { photo: Photo | null; expiresAt: number };

const HIT_MS = 6 * 3_600_000; // 사진이 있으면 6시간
const MISS_MS = 3_600_000; // 사진이 정말 없으면(0장) 1시간 뒤 다시 확인
const ERROR_MS = 60_000; // 텔레그램이 잠깐 안 줄 때는 1분 뒤 다시 (12/14: 오류도 1시간 '없음'으로 기억돼 A 로 보였음)
const CACHE_MAX = 3000;
const CALL_TIMEOUT_MS = 8000;

/**
 * 회원 본인의 텔레그램 프로필 사진 (MY 버튼).
 * 텔레링크 봇으로 사진을 "읽기만" 한다 (getUserProfilePhotos · getFile). 메시지는 절대 보내지 않는다.
 * 사진을 비공개로 둔 회원은 텔레그램이 주지 않으므로 null.
 */
@Injectable()
export class UserPhotoService {
  private readonly logger = new Logger(UserPhotoService.name);
  private readonly cache = new Map<string, Cached>();

  constructor(private readonly config: ConfigService) {}

  async get(telegramId: number | string): Promise<Photo | null> {
    const key = String(telegramId);
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.photo;
    let photo: Photo | null = null;
    let failed = false;
    try {
      photo = await this.fetchPhoto(key);
    } catch (error) {
      failed = true;
      this.logger.warn(
        `프로필 사진 읽기 실패: ${error instanceof Error ? error.message : String(error)}`,
      );
      // 잠깐의 오류면 예전 사진을 그대로 쓴다
      if (hit?.photo) {
        hit.expiresAt = Date.now() + ERROR_MS;
        return hit.photo;
      }
    }
    if (this.cache.size >= CACHE_MAX) {
      const oldest: string | undefined = this.cache.keys().next().value as
        | string
        | undefined;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, {
      photo,
      expiresAt: Date.now() + (photo ? HIT_MS : failed ? ERROR_MS : MISS_MS),
    });
    return photo;
  }

  /** 어드민 확인용: 텔레그램이 이 회원 사진을 봇에게 주는지 (사진 바이트는 안 돌려줌) */
  async diagnose(telegramId: number) {
    const token = this.token();
    if (!token) return { ok: false, reason: 'no_token' };
    const cached = this.cache.get(String(telegramId));
    const trace: string[] = [];
    let photo: Photo | null = null;
    try {
      photo = await this.fetchPhoto(String(telegramId), trace);
    } catch (error) {
      trace.push(
        `error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    // 진단하면서 새로 받은 결과로 바로 바꿔 둔다
    if (photo)
      this.cache.set(String(telegramId), {
        photo,
        expiresAt: Date.now() + HIT_MS,
      });
    return {
      ok: Boolean(photo),
      bytes: photo?.data.length ?? 0,
      cachedBefore: cached ? Boolean(cached.photo) : null,
      trace,
    };
  }

  private token(): string {
    const t = (this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '').trim();
    return t && !t.includes('placeholder') ? t : '';
  }

  private async call<T>(
    token: string,
    method: string,
    query: string,
  ): Promise<T | null> {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/${method}?${query}`,
      { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) },
    );
    const body = (await res.json()) as { ok: boolean; result?: T };
    return body.ok ? (body.result ?? null) : null;
  }

  private async fetchPhoto(
    userId: string,
    trace: string[] = [],
  ): Promise<Photo | null> {
    const token = this.token();
    if (!token || !/^\d+$/.test(userId)) return null;
    const photos = await this.call<{
      total_count: number;
      photos: { file_id: string; width: number }[][];
    }>(token, 'getUserProfilePhotos', `user_id=${userId}&limit=1`);
    const sizes = photos?.photos?.[0];
    trace.push(
      `photos total=${photos?.total_count ?? 'null'} sizes=${sizes?.length ?? 0}`,
    );
    if (!photos) throw new Error('getUserProfilePhotos 응답 없음');
    // 정말 사진이 없거나(0장) 비공개일 때만 "없음"
    if (!sizes?.length) return null;
    // 동그라미 32px 라서 160px 정도면 충분 (없으면 가장 큰 것)
    const pick =
      [...sizes]
        .sort((a, b) => a.width - b.width)
        .find((s) => s.width >= 160) ?? sizes[sizes.length - 1];
    const file = await this.call<{ file_path?: string }>(
      token,
      'getFile',
      `file_id=${encodeURIComponent(pick.file_id)}`,
    );
    trace.push(`getFile path=${file?.file_path ? 'yes' : 'no'}`);
    if (!file?.file_path) throw new Error('getFile 응답 없음');
    const res = await fetch(
      `https://api.telegram.org/file/bot${token}/${file.file_path}`,
      { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) },
    );
    trace.push(
      `download ${res.status} ${res.headers.get('content-type') ?? ''}`,
    );
    if (!res.ok) throw new Error(`사진 받기 ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    trace.push(`bytes ${data.length}`);
    if (data.length === 0 || data.length > 1024 * 1024) return null;
    return {
      data,
      mime: res.headers.get('content-type')?.startsWith('image/')
        ? res.headers.get('content-type')!
        : 'image/jpeg',
    };
  }
}
