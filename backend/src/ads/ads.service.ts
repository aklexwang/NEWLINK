import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdBanner } from './ad-banner.entity';
import { BannerImageService } from './banner-image.service';
import { AdStatsService } from './ad-stats.service';
import { AppSetting } from './app-setting.entity';
import {
  BANNER_PLACEMENT_HOME,
  normalizeBannerPlacement,
  BANNER_ROTATE_KEY,
  isBannerLive,
  kstDateBoundary,
  normalizeBannerLink,
  parseRotateSeconds,
  BANNER_SLOTS,
  bannerSlotOf,
  parseBannerKeywords,
  pickSearchBanners,
  holdsSeconds,
  parseBannerSeconds,
  parseSlotPrice,
  parseSlotTotal,
  slotPriceKey,
  slotTotalKey,
  usedSlotSeconds,
  type BannerSlot,
} from './ad-banner.logic';
import { applyPayment, daysLeft } from './ad-payment.logic';

export type BannerInput = {
  title?: unknown;
  link?: unknown;
  startsOn?: unknown;
  endsOn?: unknown;
  sortOrder?: unknown;
  isActive?: unknown;
  paidUsdt?: unknown;
  paidOn?: unknown;
  advertiserTelegramId?: unknown;
  placement?: unknown;
  displaySeconds?: unknown;
  keywords?: unknown;
};

function toBool(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  return value === true || value === 'true' || value === '1' || value === 1;
}

@Injectable()
export class AdsService {
  private publicCache: {
    at: number;
    value: { rotateSeconds: number; live: AdBanner[] };
  } | null = null;

  constructor(
    @InjectRepository(AdBanner)
    private readonly bannerRepository: Repository<AdBanner>,
    @InjectRepository(AppSetting)
    private readonly settingRepository: Repository<AppSetting>,
    private readonly stats: AdStatsService,
    private readonly bannerImage: BannerImageService,
  ) {}

  /** 입력의 광고회원 값을 확인해서 row 에 넣는다 */
  private async applyAdvertiser(row: Partial<AdBanner>, input: BannerInput) {
    if (input.advertiserTelegramId === undefined) return;
    const r = await this.stats.resolveAdvertiser(input.advertiserTelegramId);
    if (!r.ok) throw new BadRequestException(r.error);
    row.advertiserTelegramId = r.value;
  }

  async rotateSeconds(): Promise<number> {
    const row = await this.settingRepository.findOne({
      where: { key: BANNER_ROTATE_KEY },
    });
    return parseRotateSeconds(row?.value);
  }

  async setRotateSeconds(raw: unknown): Promise<number> {
    const seconds = parseRotateSeconds(raw);
    await this.settingRepository.save({
      key: BANNER_ROTATE_KEY,
      value: String(seconds),
    });
    this.publicCache = null;
    return seconds;
  }

  private publicShape(banner: AdBanner) {
    return {
      id: banner.id,
      title: banner.title,
      link: banner.link,
      imageUrl: `/api/ads/banners/${banner.id}/image?v=${banner.imageVersion}`,
      /** 영상 배너면 true (12/28) */
      isVideo: (banner.imageMime || '').startsWith('video/'),
      /** 영상이 안 돌 때 대신 깔아 줄 첫 장면 사진 (12/30) */
      posterUrl: (banner.imageMime || '').startsWith('video/')
        ? `/api/ads/banners/${banner.id}/poster?v=${banner.imageVersion}`
        : null,
      /** 한 바퀴에서 이 광고를 보여 주는 초 */
      seconds: banner.displaySeconds || 5,
    };
  }

  /** 자리별 총 노출시간·1초당 한 달 단가 */
  async slotSettings(): Promise<
    Record<BannerSlot, { totalSeconds: number; pricePerSecond: number }>
  > {
    const keys = BANNER_SLOTS.flatMap((s) => [
      slotTotalKey(s),
      slotPriceKey(s),
    ]);
    const rows = await this.settingRepository.find();
    const m = new Map(
      rows.filter((r) => keys.includes(r.key)).map((r) => [r.key, r.value]),
    );
    const out = {} as Record<
      BannerSlot,
      { totalSeconds: number; pricePerSecond: number }
    >;
    for (const slot of BANNER_SLOTS) {
      out[slot] = {
        totalSeconds: parseSlotTotal(m.get(slotTotalKey(slot))),
        pricePerSecond: parseSlotPrice(m.get(slotPriceKey(slot))),
      };
    }
    return out;
  }

  /** 어드민: 자리 총 노출시간·단가 바꾸기 (이미 팔린 초보다 줄일 수 없음) */
  async setSlotSettings(input: {
    slot?: unknown;
    totalSeconds?: unknown;
    pricePerSecond?: unknown;
  }) {
    const slot = BANNER_SLOTS.find((s) => s === input.slot);
    if (!slot) throw new BadRequestException('광고 자리를 다시 골라 주세요.');
    if (input.totalSeconds !== undefined) {
      const total = Math.round(Number(input.totalSeconds));
      if (!Number.isFinite(total) || total < 1 || total > 3600)
        throw new BadRequestException('총 노출시간은 1~3600초로 넣어 주세요.');
      const rows = await this.bannerRepository.find();
      const used = usedSlotSeconds(rows, slot);
      if (total < used)
        throw new BadRequestException(
          `이미 ${used}초가 팔려 있어서 ${total}초로 줄일 수 없어요. 광고 초를 먼저 줄여 주세요.`,
        );
      await this.settingRepository.save({
        key: slotTotalKey(slot),
        value: String(total),
      });
    }
    if (input.pricePerSecond !== undefined) {
      await this.settingRepository.save({
        key: slotPriceKey(slot),
        value: String(parseSlotPrice(input.pricePerSecond)),
      });
    }
    this.publicCache = null;
    return this.slotSettings();
  }

  /** 저장 전에: 같은 자리 팔린 초 합계가 총 노출시간을 넘지 않는지 */
  private async checkSlotRoom(
    next: Pick<
      AdBanner,
      'placement' | 'isActive' | 'endsAt' | 'displaySeconds'
    >,
    excludeId?: string,
  ) {
    if (!holdsSeconds(next)) return;
    const slot = bannerSlotOf(next.placement);
    const [rows, settings] = await Promise.all([
      this.bannerRepository.find(),
      this.slotSettings(),
    ]);
    const used = usedSlotSeconds(rows, slot, new Date(), excludeId);
    const total = settings[slot].totalSeconds;
    if (used + next.displaySeconds > total) {
      const left = Math.max(0, total - used);
      throw new BadRequestException(
        `${slot === 'home' ? '홈 배너' : slot === 'favorites' ? '즐겨찾기 배너' : slot === 'search' ? '검색 결과 배너' : '카테고리 배너'} 남은 시간이 ${left}초예요 (사용 ${used}초 / 총 ${total}초). 초를 줄이거나 총 노출시간을 늘려 주세요.`,
      );
    }
  }

  /**
   * 회원 화면 배너 + 넘김 간격(1분 캐시).
   * place='home'(기본) 이면 홈 광고, 'category' 면 category 에 맞는 광고(없으면 카테고리 메인 → 홈).
   */
  async listPublic(place: string = 'home', category?: string, query?: string) {
    if (!this.publicCache || Date.now() - this.publicCache.at >= 60_000) {
      const rows = await this.bannerRepository.find({
        order: { sortOrder: 'ASC', createdAt: 'DESC' },
      });
      const now = new Date();
      this.publicCache = {
        at: Date.now(),
        value: {
          rotateSeconds: await this.rotateSeconds(),
          live: rows.filter((row) => isBannerLive(row, now)),
        },
      };
    }
    const { rotateSeconds, live } = this.publicCache.value;
    // 초 단위 판매: 카테고리 배너는 어느 카테고리 화면에서든 같은 한 바퀴 (카테고리 배너 전부)
    void category;
    const picked =
      place === 'category'
        ? live.filter((b) => bannerSlotOf(b.placement) === 'category')
        : place === 'favorites'
          ? live.filter((b) => bannerSlotOf(b.placement) === 'favorites')
          : place === 'search'
            ? pickSearchBanners(
                live.filter((b) => bannerSlotOf(b.placement) === 'search'),
                query,
              )
          : place === 'stars'
            ? live.filter((b) => bannerSlotOf(b.placement) === 'stars')
            : live.filter(
                (b) =>
                  (b.placement || BANNER_PLACEMENT_HOME) ===
                  BANNER_PLACEMENT_HOME,
              );
    return {
      rotateSeconds,
      banners: picked.map((row) => this.publicShape(row)),
    };
  }

  /** 영상이면 첫 장면 사진을 만든다. 사진 배너면 만들 것이 없다. */
  private async makePoster(image: { mime: string; data: Buffer }) {
    if (!image.mime.startsWith('video/')) return null;
    return this.bannerImage.poster(image.mime, image.data);
  }

  /**
   * 영상 배너의 첫 장면 사진 (12/30).
   * 아직 담아 둔 게 없는 예전 광고는 이때 한 번 만들어 담아 둔다.
   */
  async poster(id: string): Promise<{ mime: string; data: Buffer }> {
    const row = await this.bannerRepository
      .createQueryBuilder('b')
      .addSelect('b.posterData')
      .addSelect('b.imageData')
      .where('b.id = :id', { id })
      .getOne();
    if (!row) throw new NotFoundException('배너가 없습니다.');
    if (row.posterData && row.posterMime)
      return { mime: row.posterMime, data: Buffer.from(row.posterData) };
    if (!(row.imageMime || '').startsWith('video/'))
      return { mime: row.imageMime, data: Buffer.from(row.imageData) };
    const made = await this.makePoster({
      mime: row.imageMime,
      data: Buffer.from(row.imageData),
    });
    if (!made) throw new NotFoundException('첫 장면 사진이 없습니다.');
    await this.bannerRepository.update(id, {
      posterMime: made.mime,
      posterData: made.data,
    });
    return made;
  }

  async image(id: string): Promise<{ mime: string; data: Buffer }> {
    const row = await this.bannerRepository
      .createQueryBuilder('b')
      .addSelect('b.imageData')
      .where('b.id = :id', { id })
      .getOne();
    if (!row) throw new NotFoundException('배너가 없습니다.');
    return { mime: row.imageMime, data: Buffer.from(row.imageData) };
  }

  async click(id: string): Promise<void> {
    await this.stats.recordClick('banner', id);
  }

  /** 어드민 목록(이미지 데이터 빼고) */
  async listAdmin() {
    const rows = await this.bannerRepository.find({
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    const now = new Date();
    const totals = await this.stats.totals('banner');
    const names = await this.stats.advertiserNames(
      rows.map((r) => r.advertiserTelegramId as number),
    );
    const slots = await this.slotSettings();
    return {
      rotateSeconds: await this.rotateSeconds(),
      slots: Object.fromEntries(
        BANNER_SLOTS.map((slot) => [
          slot,
          { ...slots[slot], usedSeconds: usedSlotSeconds(rows, slot, now) },
        ]),
      ),
      banners: rows.map((row) => ({
        displaySeconds: row.displaySeconds || 5,
        slot: bannerSlotOf(row.placement),
        holdsSeconds: holdsSeconds(row, now),
        impressions: totals.get(row.id)?.impressions ?? 0,
        advertiserTelegramId: row.advertiserTelegramId,
        advertiserName:
          row.advertiserTelegramId != null
            ? (names.get(row.advertiserTelegramId) ?? null)
            : null,
        ...this.publicShape(row),
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        sortOrder: row.sortOrder,
        placement: row.placement || BANNER_PLACEMENT_HOME,
        keywords: row.keywords ?? '',
        isActive: row.isActive,
        clicks: row.clicks,
        paidUsdt: row.paidUsdt,
        paidOn: row.paidOn,
        daysLeft: daysLeft(row.endsAt, now),
        live: isBannerLive(row, now),
        createdAt: row.createdAt,
      })),
    };
  }

  private async checkImage(
    file: { buffer?: Buffer; size?: number } | undefined,
  ) {
    if (!file?.buffer?.length)
      throw new BadRequestException('배너 이미지를 올려 주세요.');
    const out = await this.bannerImage.prepare(file.buffer);
    if (!out) throw new BadRequestException('배너 이미지를 올려 주세요.');
    return out;
  }

  private applyInput(
    row: Partial<AdBanner>,
    input: BannerInput,
    creating: boolean,
  ) {
    if (input.title !== undefined || creating) {
      const title =
        typeof input.title === 'string' ? input.title.trim().slice(0, 100) : '';
      if (!title) throw new BadRequestException('광고 이름을 넣어 주세요.');
      row.title = title;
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
    if (input.startsOn !== undefined)
      row.startsAt = kstDateBoundary(input.startsOn, false);
    if (input.endsOn !== undefined)
      row.endsAt = kstDateBoundary(input.endsOn, true);
    if (input.sortOrder !== undefined) {
      const n = Math.trunc(Number(input.sortOrder));
      row.sortOrder = Number.isFinite(n) ? Math.max(0, Math.min(999, n)) : 0;
    }
    if (input.isActive !== undefined || creating) {
      row.isActive = toBool(input.isActive, true);
    }
    if (input.placement !== undefined || creating) {
      const placement = normalizeBannerPlacement(input.placement);
      if (!placement)
        throw new BadRequestException('광고 자리를 다시 골라 주세요.');
      row.placement = placement;
    }
    if (input.keywords !== undefined) {
      const words = parseBannerKeywords(input.keywords);
      row.keywords = words.length ? words.join(', ') : null;
    }
    if (input.displaySeconds !== undefined || creating) {
      const sec =
        input.displaySeconds === undefined || input.displaySeconds === ''
          ? 5
          : parseBannerSeconds(input.displaySeconds);
      if (sec == null)
        throw new BadRequestException('노출 초는 1~600초로 넣어 주세요.');
      row.displaySeconds = sec;
    }
    applyPayment(row, input);
  }

  async create(
    input: BannerInput,
    file: { buffer?: Buffer; size?: number } | undefined,
  ) {
    const image = await this.checkImage(file);
    const poster = await this.makePoster(image);
    const row: Partial<AdBanner> = {
      id: randomUUID(),
      imageMime: image.mime,
      imageData: image.data,
      posterMime: poster?.mime ?? null,
      posterData: poster?.data ?? null,
      imageVersion: Date.now().toString(36),
      clicks: 0,
      sortOrder: 0,
      startsAt: null,
      endsAt: null,
    };
    this.applyInput(row, input, true);
    await this.applyAdvertiser(row, input);
    await this.checkSlotRoom(row as AdBanner);
    await this.bannerRepository.insert(row);
    this.publicCache = null;
    return { id: row.id };
  }

  async update(
    id: string,
    input: BannerInput,
    file: { buffer?: Buffer; size?: number } | undefined,
  ) {
    const existing = await this.bannerRepository.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('배너가 없습니다.');
    const patch: Partial<AdBanner> = {};
    this.applyInput(patch, input, false);
    await this.applyAdvertiser(patch, input);
    await this.checkSlotRoom({ ...existing, ...patch }, id);
    if (file?.buffer?.length) {
      const image = await this.checkImage(file);
      const poster = await this.makePoster(image);
      patch.imageMime = image.mime;
      patch.imageData = image.data;
      patch.posterMime = poster?.mime ?? null;
      patch.posterData = poster?.data ?? null;
      patch.imageVersion = Date.now().toString(36);
    }
    if (Object.keys(patch).length > 0)
      await this.bannerRepository.update(id, patch);
    this.publicCache = null;
    return { id };
  }

  async remove(id: string) {
    await this.bannerRepository.delete({ id });
    this.publicCache = null;
    return { ok: true };
  }
}
