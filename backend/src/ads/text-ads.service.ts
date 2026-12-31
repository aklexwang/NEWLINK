import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  isBannerLive,
  kstDateBoundary,
  normalizeBannerLink,
} from './ad-banner.logic';
import { applyPayment, daysLeft } from './ad-payment.logic';
import { TextAd } from './text-ad.entity';

export const TEXT_AD_MAX = 100;

export type TextAdInput = {
  text?: unknown;
  link?: unknown;
  /** 글 색상 (12/31) */
  color?: unknown;
  startsOn?: unknown;
  endsOn?: unknown;
  sortOrder?: unknown;
  isActive?: unknown;
  paidUsdt?: unknown;
  paidOn?: unknown;
};

/** 한 줄 문구 다듬기: 줄바꿈 없이 앞뒤 공백 빼고 100자까지 */
export function cleanTextAd(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return [...t].slice(0, TEXT_AD_MAX).join('');
}

/** 홈 한 줄 광고 (검색창 아래) */
@Injectable()
export class TextAdsService {
  private cache: { at: number; rows: TextAd[] } | null = null;

  constructor(
    @InjectRepository(TextAd)
    private readonly repo: Repository<TextAd>,
  ) {}

  /** 회원 화면: 지금 보일 한 줄 광고 (1분 캐시) */
  async listPublic() {
    if (!this.cache || Date.now() - this.cache.at >= 60_000) {
      const rows = await this.repo.find({
        order: { sortOrder: 'ASC', createdAt: 'DESC' },
      });
      this.cache = { at: Date.now(), rows };
    }
    const now = new Date();
    // 한 번에 하나만: 지금 켜진 것 중 순서가 가장 앞인 한 줄
    const live = this.cache.rows.find((r) => isBannerLive(r, now));
    return {
      item: live
        ? { id: live.id, text: live.text, link: live.link, color: live.color }
        : null,
    };
  }

  async click(id: string) {
    await this.repo.increment({ id }, 'clicks', 1);
  }

  async listAdmin() {
    const rows = await this.repo.find({
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    const now = new Date();
    return rows.map((r) => ({
      ...r,
      live: isBannerLive(r, now),
      daysLeft: daysLeft(r.endsAt, now),
    }));
  }

  private apply(row: Partial<TextAd>, input: TextAdInput, creating: boolean) {
    if (input.text !== undefined || creating) {
      const text = cleanTextAd(input.text);
      if (!text) throw new BadRequestException('한 줄 문구를 넣어 주세요.');
      row.text = text;
    }
    if (input.link !== undefined || creating) {
      // 링크는 비워도 된다 (12/17): 비우면 눌러도 아무 데도 안 감. 넣었는데 잘못된 링크면 알려 줌
      const empty =
        input.link == null ||
        (typeof input.link === 'string' && !input.link.trim());
      const link = empty ? null : normalizeBannerLink(input.link);
      if (!empty && !link)
        throw new BadRequestException(
          '텔레그램 링크(t.me/…)가 맞는지 확인해 주세요.',
        );
      row.link = link;
    }
    if (input.color !== undefined) {
      // 12/31: 색은 #rrggbb 만 받는다. 비우면 기본(흰색)
      const raw = typeof input.color === 'string' ? input.color.trim() : '';
      if (!raw) row.color = null;
      else if (/^#[0-9a-fA-F]{6}$/.test(raw)) row.color = raw.toLowerCase();
      else throw new BadRequestException('글 색상이 올바르지 않아요.');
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

  async create(input: TextAdInput) {
    const row: Partial<TextAd> = {
      id: randomUUID(),
      clicks: 0,
      sortOrder: 0,
      startsAt: null,
      endsAt: null,
    };
    this.apply(row, input, true);
    await this.repo.insert(row);
    this.cache = null;
    return { id: row.id };
  }

  async update(id: string, input: TextAdInput) {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('한 줄 광고가 없습니다.');
    const patch: Partial<TextAd> = {};
    this.apply(patch, input, false);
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
