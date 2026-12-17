import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  BANNER_MAX_BYTES,
  isBannerLive,
  kstDateBoundary,
  normalizeBannerLink,
  sniffImageMime,
} from './ad-banner.logic';
import { applyPayment, daysLeft } from './ad-payment.logic';
import { AppSetting } from './app-setting.entity';
import { FeedAd, type FeedAdKind } from './feed-ad.entity';

const INTERVAL_KEY = 'feed-ads:interval';
export const FEED_AD_INTERVAL_DEFAULT = 5;
const KINDS: FeedAdKind[] = ['chips', 'card', 'banner'];
const CHIP_MAX = 12;

export type FeedAdInput = {
  kind?: unknown;
  title?: unknown;
  text?: unknown;
  link?: unknown;
  items?: unknown;
  removeImage?: unknown;
  startsOn?: unknown;
  endsOn?: unknown;
  sortOrder?: unknown;
  isActive?: unknown;
  paidUsdt?: unknown;
  paidOn?: unknown;
};

type Chip = { emoji: string; label: string; link: string | null };

function cleanLine(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/\s+/g, ' ').trim();
  return t ? [...t].slice(0, max).join('') : null;
}

function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return t ? [...t].slice(0, max).join('') : null;
}

/** 버튼 묶음: [{emoji,label,link}] (JSON 글자 또는 배열) */
export function parseChips(raw: unknown): Chip[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      throw new BadRequestException('버튼 목록을 읽지 못했어요.');
    }
  }
  if (!Array.isArray(list)) return [];
  const out: Chip[] = [];
  for (const item of list.slice(0, CHIP_MAX)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label = cleanLine(rec.label, 20);
    const rawLink = typeof rec.link === 'string' ? rec.link.trim() : '';
    const link = rawLink ? normalizeBannerLink(rawLink) : null;
    if (!label || (rawLink && !link)) continue;
    out.push({ emoji: cleanLine(rec.emoji, 4) ?? '', label, link });
  }
  return out;
}

/** 피드 광고 자리: 몇 개마다 한 칸 (2~50) */
export function parseInterval(raw: unknown): number {
  const n = Math.trunc(Number(raw));
  if (!Number.isFinite(n)) return FEED_AD_INTERVAL_DEFAULT;
  return Math.max(2, Math.min(50, n));
}

/** 홈 피드 광고 (12/16) */
@Injectable()
export class FeedAdsService {
  private cache: { at: number; rows: FeedAd[]; interval: number } | null = null;

  constructor(
    @InjectRepository(FeedAd)
    private readonly repo: Repository<FeedAd>,
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
  ) {}

  async interval(): Promise<number> {
    const row = await this.settings.findOne({ where: { key: INTERVAL_KEY } });
    return row ? parseInterval(row.value) : FEED_AD_INTERVAL_DEFAULT;
  }

  async setInterval(raw: unknown): Promise<number> {
    const n = parseInterval(raw);
    await this.settings.save({ key: INTERVAL_KEY, value: String(n) });
    this.cache = null;
    return n;
  }

  private shape(r: FeedAd) {
    return {
      id: r.id,
      kind: r.kind,
      title: r.title,
      text: r.text,
      link: r.link,
      items:
        r.kind === 'chips' && r.items ? (JSON.parse(r.items) as Chip[]) : [],
      imageUrl: r.imageVersion
        ? `/api/ads/feed/${r.id}/image?v=${r.imageVersion}`
        : null,
    };
  }

  /** 회원 화면: 지금 켜진 피드 광고(순서대로) + 몇 개마다 (1분 캐시) */
  async listPublic() {
    if (!this.cache || Date.now() - this.cache.at >= 60_000) {
      const rows = await this.repo.find({
        order: { sortOrder: 'ASC', createdAt: 'DESC' },
      });
      this.cache = { at: Date.now(), rows, interval: await this.interval() };
    }
    const now = new Date();
    return {
      interval: this.cache.interval,
      items: this.cache.rows
        .filter((r) => isBannerLive(r, now))
        .map((r) => this.shape(r)),
    };
  }

  async click(id: string) {
    await this.repo.increment({ id }, 'clicks', 1);
  }

  async image(id: string): Promise<{ mime: string; data: Buffer }> {
    const row = await this.repo
      .createQueryBuilder('a')
      .addSelect('a.imageData')
      .where('a.id = :id', { id })
      .getOne();
    if (!row?.imageData || !row.imageMime) throw new NotFoundException();
    return { mime: row.imageMime, data: Buffer.from(row.imageData) };
  }

  async listAdmin() {
    const rows = await this.repo.find({
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    const now = new Date();
    return {
      interval: await this.interval(),
      items: rows.map((r) => ({
        ...this.shape(r),
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        sortOrder: r.sortOrder,
        isActive: r.isActive,
        clicks: r.clicks,
        paidUsdt: r.paidUsdt,
        paidOn: r.paidOn,
        live: isBannerLive(r, now),
        daysLeft: daysLeft(r.endsAt, now),
      })),
    };
  }

  private checkImage(file: { buffer?: Buffer } | undefined) {
    if (!file?.buffer?.length) return null;
    if (file.buffer.length > BANNER_MAX_BYTES)
      throw new BadRequestException('이미지는 1MB 이하로 올려 주세요.');
    const mime = sniffImageMime(file.buffer);
    if (!mime)
      throw new BadRequestException('JPG·PNG·WebP 이미지만 올릴 수 있어요.');
    return { mime, data: file.buffer };
  }

  private apply(
    row: Partial<FeedAd>,
    input: FeedAdInput,
    kind: FeedAdKind,
    creating: boolean,
  ) {
    if (input.title !== undefined || creating) {
      const title = cleanLine(input.title, 100);
      if (!title)
        throw new BadRequestException(
          kind === 'chips' ? '제목을 넣어 주세요.' : '이름을 넣어 주세요.',
        );
      row.title = title;
    }
    if (input.text !== undefined) row.text = cleanText(input.text, 400);
    if (input.link !== undefined || (creating && kind !== 'chips')) {
      const link =
        input.link === '' || input.link == null
          ? null
          : normalizeBannerLink(input.link);
      if (input.link && !link)
        throw new BadRequestException('텔레그램 링크(t.me/…)를 넣어 주세요.');
      row.link = link;
    }
    if (input.items !== undefined || (creating && kind === 'chips')) {
      const chips = parseChips(input.items);
      if (kind === 'chips' && chips.length === 0)
        throw new BadRequestException(
          '버튼을 하나 이상 넣어 주세요 (이름·링크).',
        );
      row.items = kind === 'chips' ? JSON.stringify(chips) : null;
    }
    if (input.startsOn !== undefined)
      row.startsAt = kstDateBoundary(input.startsOn, false);
    if (input.endsOn !== undefined)
      row.endsAt = kstDateBoundary(input.endsOn, true);
    if (input.sortOrder !== undefined) {
      const n = Math.trunc(Number(input.sortOrder));
      row.sortOrder = Number.isFinite(n) ? Math.max(0, Math.min(999, n)) : 0;
    }
    if (input.isActive !== undefined)
      row.isActive = input.isActive === true || input.isActive === 'true';
    else if (creating) row.isActive = true;
    applyPayment(row, input);
  }

  async create(input: FeedAdInput, file?: { buffer?: Buffer }) {
    const kind = KINDS.includes(input.kind as FeedAdKind)
      ? (input.kind as FeedAdKind)
      : null;
    if (!kind)
      throw new BadRequestException(
        '광고 모양(버튼 묶음·광고 글·이미지)을 골라 주세요.',
      );
    const image = this.checkImage(file);
    if (kind === 'banner' && !image)
      throw new BadRequestException('이미지를 올려 주세요.');
    const row: Partial<FeedAd> = {
      id: randomUUID(),
      kind,
      clicks: 0,
      sortOrder: 0,
      startsAt: null,
      endsAt: null,
      text: null,
      link: null,
      items: null,
    };
    this.apply(row, input, kind, true);
    if (image) {
      row.imageMime = image.mime;
      row.imageData = image.data;
      row.imageVersion = String(Date.now());
    }
    await this.repo.insert(row);
    this.cache = null;
    return { id: row.id };
  }

  async update(id: string, input: FeedAdInput, file?: { buffer?: Buffer }) {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('피드 광고가 없습니다.');
    const patch: Partial<FeedAd> = {};
    this.apply(patch, input, existing.kind, false);
    const image = this.checkImage(file);
    if (image) {
      patch.imageMime = image.mime;
      patch.imageData = image.data;
      patch.imageVersion = String(Date.now());
    } else if (
      (input.removeImage === true || input.removeImage === 'true') &&
      existing.kind !== 'banner'
    ) {
      patch.imageMime = null;
      patch.imageData = null;
      patch.imageVersion = null;
    }
    if (Object.keys(patch).length) await this.repo.update(id, patch);
    this.cache = null;
    return { id };
  }

  async remove(id: string) {
    await this.repo.delete({ id });
    this.cache = null;
    return { ok: true };
  }
}
