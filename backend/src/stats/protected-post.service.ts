import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Repository } from 'typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import type { Channel } from '../channels/channel.entity';
import { MtprotoCollectorService } from './mtproto-collector.service';

/** 어드민이 허용한 콘텐츠 보호 방 (기본: 아시아뉴스 — 12/13 사장님 결정, 운영자가 반대하면 뺀다) */
export const KEY_PROTECTED_ROOMS = 'feed:protected-media-rooms';
const DEFAULT_ROOMS = ['raison777'];
/** 사장님이 콕 집어 허용한 방 (어드민 목록과 별도로 항상 허용). 12/15: 표검사 채널·공익채널 (광고주, 채널 주인 허락) */
// 12/16: 표검사 공익채널 비공개 초대링크(+5OlDaniE9MBiMDc1)도 사장님이 채널 운영자와 이야기 끝냄
const OWNER_APPROVED_ROOMS = ['pyo1104', 'pyo_1004', 'cae8bb380dcb54f938d621e48'];
const DIR = join(tmpdir(), 'feed-protected');
const HIT_MS = 6 * 60 * 60 * 1000;
const MISS_MS = 5 * 60 * 1000;
const MAX_FILES = 400;

/** 아이디 없는 비공개 방의 목록 이름 (채널 UUID 에서) */
export function privateRoomKey(channelId: string): string {
  return `c${channelId.replace(/-/g, '').toLowerCase().slice(0, 24)}`;
}

export function protectedMediaName(
  username: string,
  messageId: number,
  n: number,
): string {
  return `${username.toLowerCase()}_${messageId}_${n}.jpg`;
}

export function isProtectedMediaName(name: string): boolean {
  return /^[a-z0-9_]{4,32}_\d{1,10}_\d\.jpg$/.test(name);
}

/** 텔레그램 공개 웹에서 "앱에서 보세요"만 나오는 보호 채널 글: 회원 수집 계정으로 읽어 잠시 보관 */
@Injectable()
export class ProtectedPostService {
  private readonly logger = new Logger(ProtectedPostService.name);
  private readonly meta = new Map<
    string,
    { at: number; data: { text: string; images: string[] } | null }
  >();
  private readonly inflight = new Map<
    string,
    Promise<{ text: string; images: string[] } | null>
  >();
  private roomsCache: { at: number; rooms: string[] } | null = null;

  constructor(
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    private readonly collector: MtprotoCollectorService,
  ) {}

  async rooms(): Promise<string[]> {
    if (this.roomsCache && Date.now() - this.roomsCache.at < 60_000)
      return this.roomsCache.rooms;
    const row = await this.settings.findOne({
      where: { key: KEY_PROTECTED_ROOMS },
    });
    let rooms = DEFAULT_ROOMS;
    if (row) {
      try {
        const parsed = JSON.parse(row.value) as unknown;
        if (Array.isArray(parsed))
          rooms = parsed
            .filter((v): v is string => typeof v === 'string')
            .map((v) => v.replace(/^@/, '').toLowerCase().trim())
            .filter((v) => /^[a-z0-9_]{4,32}$/.test(v));
      } catch {
        rooms = DEFAULT_ROOMS;
      }
    }
    rooms = [...new Set([...rooms, ...OWNER_APPROVED_ROOMS])];
    this.roomsCache = { at: Date.now(), rooms };
    return rooms;
  }

  async setRooms(list: string[]): Promise<string[]> {
    const rooms = [
      ...new Set(
        list
          .map((v) => String(v).replace(/^@/, '').toLowerCase().trim())
          .filter((v) => /^[a-z0-9_]{4,32}$/.test(v)),
      ),
    ].slice(0, 30);
    await this.settings.save({
      key: KEY_PROTECTED_ROOMS,
      value: JSON.stringify(rooms),
    });
    this.roomsCache = null;
    if (rooms.length === 0) this.meta.clear();
    return rooms;
  }

  async allowed(username: string): Promise<boolean> {
    return (await this.rooms()).includes(username.toLowerCase());
  }

  async get(
    channel: Channel,
    username: string,
    messageId: number,
  ): Promise<{ text: string; images: string[] } | null> {
    if (!(await this.allowed(username))) return null;
    const key = `${username.toLowerCase()}/${messageId}`;
    const hit = this.meta.get(key);
    if (hit && Date.now() - hit.at < (hit.data ? HIT_MS : MISS_MS))
      return hit.data;
    let job = this.inflight.get(key);
    if (!job) {
      job = this.load(channel, username, messageId)
        .catch((error: unknown) => {
          this.logger.warn(`보호 글 읽기 실패 ${key}: ${String(error)}`);
          return null;
        })
        .then((data) => {
          this.meta.set(key, { at: Date.now(), data });
          return data;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, job);
    }
    return job;
  }

  private async load(channel: Channel, username: string, messageId: number) {
    const res = await this.collector.fetchProtectedPost(channel, messageId);
    if (!res || (!res.text && res.photos.length === 0)) return null;
    await fs.mkdir(DIR, { recursive: true });
    const images: string[] = [];
    for (let i = 0; i < res.photos.length; i += 1) {
      const name = protectedMediaName(username, messageId, i);
      await fs.writeFile(join(DIR, name), res.photos[i]);
      images.push(`/api/media/feed-protected/${name}`);
    }
    void this.prune();
    return { text: res.text.slice(0, 1500), images };
  }

  /** 서빙: 이미 읽어 둔 파일만 (여기서 새로 텔레그램을 부르지 않는다) */
  async file(name: string): Promise<Buffer | null> {
    if (!isProtectedMediaName(name)) return null;
    const username = name.replace(/_\d+_\d\.jpg$/, '');
    if (!(await this.allowed(username))) return null;
    try {
      return await fs.readFile(join(DIR, name));
    } catch {
      return null;
    }
  }

  private async prune() {
    try {
      const names = await fs.readdir(DIR);
      if (names.length <= MAX_FILES) return;
      const stats = await Promise.all(
        names.map(async (n) => ({
          n,
          t: (await fs.stat(join(DIR, n))).mtimeMs,
        })),
      );
      stats.sort((a, b) => a.t - b.t);
      for (const s of stats.slice(0, names.length - MAX_FILES))
        await fs.unlink(join(DIR, s.n)).catch(() => undefined);
    } catch {
      /* ignore */
    }
  }
}
