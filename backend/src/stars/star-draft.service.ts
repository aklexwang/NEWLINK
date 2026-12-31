import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Or, Repository } from 'typeorm';
import { StarDraft } from './star-draft.entity';
import { StarPrediction } from './star.entity';

/** 가져오는 곳 (12/30: 한국 관련 예감) */
const SOURCE = 'polymarket';
const LIST_URL =
  'https://gamma-api.polymarket.com/events?tag_slug=south-korea&closed=false&limit=60&order=endDate&ascending=true';
const ONE_URL = (slug: string) =>
  `https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(slug)}`;

interface GammaMarket {
  question?: string;
  outcomes?: string;
  outcomePrices?: string;
  endDate?: string;
  closed?: boolean;
  umaResolutionStatus?: string;
}
interface GammaEvent {
  slug?: string;
  title?: string;
  endDate?: string;
  closed?: boolean;
  markets?: GammaMarket[];
}

/** 무료 번역 (MyMemory). 안 되면 원문 그대로 둔다 — 어차피 사장님이 고쳐서 올린다 */
async function translateToKorean(text: string): Promise<string | null> {
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 450),
    )}&langpair=en|ko`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      responseStatus?: number | string;
      responseData?: { translatedText?: string };
    };
    const out = body?.responseData?.translatedText?.trim();
    if (!out) return null;
    if (/^[a-zA-Z0-9\s\p{P}]+$/u.test(out)) return null; // 번역이 안 된 경우
    return out.slice(0, 300);
  } catch {
    return null;
  }
}

const parseList = (raw: unknown): string[] => {
  if (typeof raw !== 'string') return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.map((x) => String(x)) : [];
  } catch {
    return [];
  }
};

/**
 * 예감 거리 가져오기 (12/30 사장님 요청).
 * - 회원 화면에는 아무것도 바로 안 나간다. 어드민 "대기함"에만 쌓인다.
 * - 그쪽에서 정답이 확정되면 그 번호를 적어 두고, 정산은 사장님이 눌러서 한다.
 */
@Injectable()
export class StarDraftService {
  private readonly logger = new Logger(StarDraftService.name);

  constructor(
    @InjectRepository(StarDraft)
    private readonly drafts: Repository<StarDraft>,
    @InjectRepository(StarPrediction)
    private readonly predictions: Repository<StarPrediction>,
  ) {}

  private async getJson(url: string): Promise<GammaEvent[] | null> {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) {
        this.logger.warn(`예감 거리 가져오기 실패: http ${res.status}`);
        return null;
      }
      const body = (await res.json()) as unknown;
      return Array.isArray(body) ? (body as GammaEvent[]) : null;
    } catch (err) {
      this.logger.warn(`예감 거리 가져오기 실패: ${String(err).slice(0, 120)}`);
      return null;
    }
  }

  /** 목록을 받아 대기함에 채운다 (이미 있는 건 비율·마감만 새로) */
  async refresh(): Promise<{ added: number; updated: number; total: number }> {
    const events = await this.getJson(LIST_URL);
    if (!events) return { added: 0, updated: 0, total: 0 };
    let added = 0;
    let updated = 0;
    for (const ev of events) {
      const market = ev.markets?.[0];
      const slug = ev.slug;
      const question = market?.question ?? ev.title;
      if (!slug || !question) continue;
      const options = parseList(market?.outcomes);
      if (options.length < 2) continue;
      const closesAt = ev.endDate ? new Date(ev.endDate) : null;
      const found = await this.drafts.findOne({
        where: { source: SOURCE, sourceId: slug },
      });
      if (found) {
        found.prices = JSON.stringify(parseList(market?.outcomePrices));
        if (closesAt && !Number.isNaN(closesAt.getTime())) found.closesAt = closesAt;
        await this.drafts.save(found);
        updated += 1;
        continue;
      }
      await this.drafts.save(
        this.drafts.create({
          source: SOURCE,
          sourceId: slug,
          question: question.slice(0, 300),
          questionKo: await translateToKorean(question),
          options: JSON.stringify(options.slice(0, 6)),
          prices: JSON.stringify(parseList(market?.outcomePrices)),
          closesAt: closesAt && !Number.isNaN(closesAt.getTime()) ? closesAt : null,
          status: 'new',
        }),
      );
      added += 1;
    }
    // 아직 한글이 없는 것 채우기 (한 번에 조금씩)
    const missing = await this.drafts.find({
      where: { status: 'new', questionKo: IsNull() },
      take: 15,
    });
    for (const d of missing) {
      const ko = await translateToKorean(d.question);
      if (!ko) continue;
      d.questionKo = ko;
      await this.drafts.save(d);
    }
    const total = await this.drafts.count({ where: { status: 'new' } });
    this.logger.log(`예감 거리: 새로 ${added}개, 갱신 ${updated}개 (대기 ${total}개)`);
    return { added, updated, total };
  }

  /**
   * 올린 예감 중 그쪽에서 정답이 나온 게 있는지 확인해 둔다 (정산은 사장님이).
   * 12/31: 마감이 지난 것만 묻는다 — 아직 진행중인 문제는 물어도 답이 없다.
   * 그래서 물어볼 게 없으면 그쪽 서버를 아예 두드리지 않는다.
   */
  async checkResolved(): Promise<number> {
    const used = await this.drafts.find({
      where: {
        status: 'used',
        resolvedIndex: IsNull(),
        closesAt: Or(IsNull(), LessThanOrEqual(new Date())),
      },
      take: 20,
    });
    let found = 0;
    for (const draft of used) {
      const events = await this.getJson(ONE_URL(draft.sourceId));
      const market = events?.[0]?.markets?.[0];
      if (!market?.closed) continue;
      const prices = parseList(market.outcomePrices).map((p) => Number(p));
      const winner = prices.findIndex((p) => p >= 0.99);
      if (winner < 0) continue;
      draft.resolvedIndex = winner;
      draft.resolvedAt = new Date();
      await this.drafts.save(draft);
      found += 1;
    }
    if (found) this.logger.log(`가져온 예감 ${found}개의 정답이 확정됐어요`);
    return found;
  }

  /** 새 예감 거리 가져오기는 하루 두 번만 (12/30: 그쪽 서버를 자주 두드리지 않는다) */
  @Cron('25 9,21 * * *', { timeZone: 'Asia/Seoul' })
  async scheduled() {
    await this.refresh();
    await this.checkResolved();
  }

  /**
   * 정답 확인은 20분마다 (12/31 사장님: 회원들이 결과를 빨리 보고 싶어 한다).
   * 마감이 지난 예감만 묻기 때문에, 평소에는 그쪽 서버에 요청이 한 건도 안 나간다.
   */
  @Cron('7,27,47 * * * *', { timeZone: 'Asia/Seoul' })
  async scheduledAnswers() {
    await this.checkResolved();
  }

  async list(status = 'new') {
    const rows = await this.drafts.find({
      where: status === 'all' ? {} : { status },
      order: { closesAt: 'ASC' },
      take: 120,
    });
    return rows.map((d) => ({
      id: d.id,
      source: d.source,
      sourceId: d.sourceId,
      link: `https://polymarket.com/event/${d.sourceId}`,
      question: d.questionKo ?? d.question,
      questionEn: d.question,
      translated: Boolean(d.questionKo),
      options: parseList(d.options),
      prices: parseList(d.prices).map((p) => Number(p)),
      closesAt: d.closesAt,
      status: d.status,
      predictionId: d.predictionId,
      resolvedIndex: d.resolvedIndex,
      resolvedAt: d.resolvedAt,
    }));
  }

  async markUsed(id: string, predictionId: string) {
    await this.drafts.update({ id }, { status: 'used', predictionId });
  }

  async hide(id: string) {
    await this.drafts.update({ id }, { status: 'hidden' });
  }

  /** 정산 추천: 올린 예감별로 그쪽 정답 번호 */
  async resolvedForPredictions(ids: string[]) {
    if (!ids.length) return new Map<string, number>();
    const rows = await this.drafts.find({ where: { status: 'used' } });
    const map = new Map<string, number>();
    for (const r of rows)
      if (r.predictionId && r.resolvedIndex != null)
        map.set(r.predictionId, r.resolvedIndex);
    return map;
  }

  /** 마감 시각이 지난 예감은 알아서 닫힌다 — 여기서는 숫자만 알려 준다 */
  async countOpenPastDue() {
    return this.predictions.count({ where: { status: 'open' } });
  }
}
