import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { User } from '../users/user.entity';
import {
  StarAccount,
  StarBet,
  StarGiftRequest,
  StarLedger,
  StarPrediction,
} from './star.entity';
import {
  DEFAULT_STAR_SETTINGS,
  nextStarResetAt,
  normalizeStarSettings,
  settlePayouts,
  starDayKey,
  type StarSettings,
} from './stars.logic';

const KEY = 'stars:settings';
const MAX_OPTIONS = 6;

/** 보기 목록 (예전 글은 option_a/b 로 만든다) */
function readOptions(p: StarPrediction): string[] {
  if (p.options) {
    try {
      const arr = JSON.parse(p.options) as unknown;
      if (Array.isArray(arr) && arr.length >= 2) return arr.map((v) => String(v));
    } catch {
      /* 아래로 */
    }
  }
  return [p.optionA, p.optionB];
}

/** 보기별로 걸린 별 */
function readTotals(p: StarPrediction, count: number): number[] {
  if (p.totals) {
    try {
      const arr = JSON.parse(p.totals) as unknown;
      if (Array.isArray(arr))
        return Array.from({ length: count }, (_, i) => Number(arr[i]) || 0);
    } catch {
      /* 아래로 */
    }
  }
  return Array.from({ length: count }, (_, i) =>
    i === 0 ? p.totalA : i === 1 ? p.totalB : 0,
  );
}

/** 예전 글의 a|b 를 번호로 */
function sideIndex(side: string): number {
  if (side === 'a') return 0;
  if (side === 'b') return 1;
  const n = Number(side);
  return Number.isFinite(n) ? n : -1;
}

@Injectable()
export class StarsService {
  private cache: { at: number; data: StarSettings } | null = null;

  constructor(
    @InjectRepository(StarAccount)
    private readonly accounts: Repository<StarAccount>,
    @InjectRepository(StarLedger)
    private readonly ledger: Repository<StarLedger>,
    @InjectRepository(StarPrediction)
    private readonly predictions: Repository<StarPrediction>,
    @InjectRepository(StarBet)
    private readonly bets: Repository<StarBet>,
    @InjectRepository(StarGiftRequest)
    private readonly gifts: Repository<StarGiftRequest>,
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  // ---------- 설정 ----------

  async getSettings(): Promise<StarSettings> {
    if (this.cache && Date.now() - this.cache.at < 30_000) return this.cache.data;
    const row = await this.settings.findOne({ where: { key: KEY } });
    let data = DEFAULT_STAR_SETTINGS;
    if (row?.value) {
      try {
        data = normalizeStarSettings(JSON.parse(row.value) as Partial<StarSettings>);
      } catch {
        data = DEFAULT_STAR_SETTINGS;
      }
    }
    this.cache = { at: Date.now(), data };
    return data;
  }

  async saveSettings(raw: Partial<StarSettings>): Promise<StarSettings> {
    const next = normalizeStarSettings({ ...(await this.getSettings()), ...raw });
    await this.settings.save({ key: KEY, value: JSON.stringify(next) });
    this.cache = { at: Date.now(), data: next };
    return next;
  }

  // ---------- 잔액 ----------

  private async account(telegramId: number): Promise<StarAccount> {
    const found = await this.accounts.findOne({ where: { telegramId } });
    if (found) return found;
    return this.accounts.save(
      this.accounts.create({ telegramId, balance: 0, signupGiven: false }),
    );
  }

  private async move(
    telegramId: number,
    delta: number,
    reason: string,
    memo?: string,
  ): Promise<number> {
    const acc = await this.account(telegramId);
    const next = acc.balance + delta;
    if (next < 0) throw new BadRequestException('달이 모자라요.');
    acc.balance = next;
    await this.accounts.save(acc);
    await this.ledger.save(
      this.ledger.create({ telegramId, delta, reason, memo: memo ?? null }),
    );
    return next;
  }

  /**
   * 회원이 들어왔을 때: 오늘치 별을 아직 안 받았으면 준다. 가입 축하 별도 여기서 한 번.
   * 같은 날 여러 번 들어와도 한 번만 준다.
   */
  async checkIn(telegramId: number) {
    const s = await this.getSettings();
    const acc = await this.account(telegramId);
    const today = starDayKey(new Date(), s.resetHour);
    let gainedDaily = 0;
    let gainedSignup = 0;
    let gainedChannel = 0;

    if (s.enabled) {
      if (!acc.signupGiven && s.signupStars > 0) {
        gainedSignup = s.signupStars;
        acc.signupGiven = true;
        acc.balance += gainedSignup;
        await this.ledger.save(
          this.ledger.create({
            telegramId,
            delta: gainedSignup,
            reason: 'signup',
            memo: '가입 축하',
          }),
        );
      } else if (!acc.signupGiven) {
        acc.signupGiven = true;
      }
      // 공지 채널에 들어와 있는 회원에게 한 번 (12/30) — 텔레그램을 새로 읽지 않고
      // 가입할 때 저장해 둔 입장 기록을 쓴다
      if (!acc.channelGiven && s.channelJoinStars > 0) {
        const user = await this.users.findOne({ where: { telegramId } });
        if (user?.noticeChannelJoinedAt) {
          gainedChannel = s.channelJoinStars;
          acc.channelGiven = true;
          acc.balance += gainedChannel;
          await this.ledger.save(
            this.ledger.create({
              telegramId,
              delta: gainedChannel,
              reason: 'channel',
              memo: '공지 채널 입장',
            }),
          );
        }
      }
      if (acc.lastDailyDay !== today && s.dailyStars > 0) {
        gainedDaily = s.dailyStars;
        acc.balance += gainedDaily;
        await this.ledger.save(
          this.ledger.create({
            telegramId,
            delta: gainedDaily,
            reason: 'daily',
            memo: today,
          }),
        );
      }
      if (acc.lastDailyDay !== today) acc.lastDailyDay = today;
      await this.accounts.save(acc);
    }

    return this.me(telegramId, {
      gainedDaily,
      gainedSignup,
      gainedChannel,
      account: acc,
      settings: s,
    });
  }

  async me(
    telegramId: number,
    extra?: {
      gainedDaily?: number;
      gainedSignup?: number;
      gainedChannel?: number;
      account?: StarAccount;
      settings?: StarSettings;
    },
  ) {
    const s = extra?.settings ?? (await this.getSettings());
    const acc = extra?.account ?? (await this.account(telegramId));
    const today = starDayKey(new Date(), s.resetHour);
    const pendingGift = await this.gifts.findOne({
      where: { telegramId, status: 'pending' },
    });
    return {
      enabled: s.enabled,
      balance: acc.balance,
      gainedDaily: extra?.gainedDaily ?? 0,
      gainedSignup: extra?.gainedSignup ?? 0,
      gainedChannel: extra?.gainedChannel ?? 0,
      gotToday: acc.lastDailyDay === today,
      nextResetAt: nextStarResetAt(new Date(), s.resetHour).toISOString(),
      dailyStars: s.dailyStars,
      betMin: s.betMin,
      betMax: s.betMax,
      giftThreshold: s.giftThreshold,
      canRequestGift: acc.balance >= s.giftThreshold && !pendingGift,
      giftRequested: Boolean(pendingGift),
    };
  }

  async history(telegramId: number, limit = 30) {
    const rows = await this.ledger.find({
      where: { telegramId },
      order: { createdAt: 'DESC' },
      take: Math.min(100, Math.max(1, limit)),
    });
    return rows.map((r) => ({
      id: r.id,
      delta: r.delta,
      reason: r.reason,
      memo: r.memo,
      at: r.createdAt,
    }));
  }

  // ---------- 달맞이 ----------

  async listPredictions(telegramId: number | null, forAdmin = false) {
    const rows = await this.predictions.find({
      order: { closesAt: 'DESC' },
      take: 40,
    });
    const mine = telegramId
      ? await this.bets.find({
          where: {
            telegramId,
            predictionId: In(rows.map((r) => r.id).concat(['00000000-0000-0000-0000-000000000000'])),
          },
        })
      : [];
    const byPrediction = new Map(mine.map((b) => [b.predictionId, b]));
    const now = Date.now();
    // 12/30 사장님: 끝난 예감은 '내가 참여한 것'만, 그것도 30일까지만 회원 화면에 남긴다
    const KEEP_DAYS = 30;
    const visible = rows.filter((p) => {
      if (forAdmin) return true; // 어드민은 전부 본다
      const closed = p.status !== 'open' || new Date(p.closesAt).getTime() <= now;
      if (!closed) return true;
      if (!telegramId || !byPrediction.has(p.id)) return false;
      const endedAt = (p.settledAt ?? p.closesAt) as Date;
      const days = (now - new Date(endedAt).getTime()) / 86_400_000;
      return days <= KEEP_DAYS;
    });
    // 12/31 사장님: 진행중은 마감이 가까운 것부터, 끝난 것은 최근 것부터
    const sorted = [...visible].sort((a, b) => {
      const aOpen = a.status === 'open' && new Date(a.closesAt).getTime() > now;
      const bOpen = b.status === 'open' && new Date(b.closesAt).getTime() > now;
      if (aOpen !== bOpen) return aOpen ? -1 : 1;
      const at = new Date(a.closesAt).getTime();
      const bt = new Date(b.closesAt).getTime();
      return aOpen ? at - bt : bt - at;
    });
    return sorted.map((p) => {
      const bet = byPrediction.get(p.id);
      const options = readOptions(p);
      const totals = readTotals(p, options.length);
      return {
        id: p.id,
        question: p.question,
        options,
        totals,
        closesAt: p.closesAt,
        status: p.status,
        closed: p.status !== 'open' || new Date(p.closesAt).getTime() <= now,
        answer: p.answer == null ? null : sideIndex(p.answer),
        myBet: bet
          ? { side: sideIndex(bet.side), amount: bet.amount, payout: bet.payout }
          : null,
      };
    });
  }

  async bet(telegramId: number, predictionId: string, side: string, amount: number) {
    const s = await this.getSettings();
    if (!s.enabled) throw new BadRequestException('지금은 달맞이를 쉬고 있어요.');
    const index = sideIndex(side);
    if (index < 0) throw new BadRequestException('어느 쪽인지 골라 주세요.');
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value < s.betMin || value > s.betMax)
      throw new BadRequestException(`달은 ${s.betMin}~${s.betMax}개까지 걸 수 있어요.`);

    const p = await this.predictions.findOne({ where: { id: predictionId } });
    if (!p) throw new NotFoundException('없는 예감이에요.');
    if (p.status !== 'open' || new Date(p.closesAt).getTime() <= Date.now())
      throw new BadRequestException('이미 마감된 예감이에요.');
    const options = readOptions(p);
    if (index >= options.length)
      throw new BadRequestException('없는 보기예요.');
    const already = await this.bets.findOne({ where: { predictionId, telegramId } });
    if (already) throw new BadRequestException('이미 달을 걸었어요.');

    await this.move(telegramId, -value, 'bet', p.question.slice(0, 100));
    await this.bets.save(
      this.bets.create({
        predictionId,
        telegramId,
        side: String(index),
        amount: value,
        payout: null,
      }),
    );
    const totals = readTotals(p, options.length);
    totals[index] += value;
    p.totals = JSON.stringify(totals);
    p.totalA = totals[0];
    p.totalB = totals[1] ?? 0;
    await this.predictions.save(p);
    return this.me(telegramId);
  }

  /** 정답을 넣고 별을 나눠 준다 (answer 는 보기 번호) */
  async settle(predictionId: string, answerIndex: number) {
    const p = await this.predictions.findOne({ where: { id: predictionId } });
    if (!p) throw new NotFoundException('없는 예감이에요.');
    if (p.status === 'settled') throw new BadRequestException('이미 정산했어요.');
    const options = readOptions(p);
    if (!(answerIndex >= 0 && answerIndex < options.length))
      throw new BadRequestException('없는 보기예요.');
    const answer = String(answerIndex);

    const rawBets = await this.bets.find({ where: { predictionId } });
    const bets = rawBets.map((b) => ({ ...b, side: String(sideIndex(b.side)) }));
    const payouts = settlePayouts(bets, answer);
    for (const b of rawBets) {
      const got = payouts.get(b.telegramId) ?? 0;
      const mine = String(sideIndex(b.side)) === answer ? got : 0;
      b.payout = mine;
      if (mine > 0)
        await this.move(b.telegramId, mine, 'win', p.question.slice(0, 100));
    }
    if (rawBets.length) await this.bets.save(rawBets);
    p.answer = answer;
    p.status = 'settled';
    p.settledAt = new Date();
    await this.predictions.save(p);
    return { ok: true, winners: payouts.size, bets: rawBets.length };
  }

  /** 문제를 취소하고 건 별을 그대로 돌려준다 */
  /**
   * 예감 아주 지우기 (12/30 사장님 지시 — 시험용으로 올린 예감 정리).
   * 진행 중인 예감은 걸어 둔 달을 돌려주기 전이라 못 지운다. 먼저 취소해야 한다.
   * 지워도 달이 오가던 기록(달 내역)은 그대로 남는다.
   */
  async deletePrediction(predictionId: string) {
    const p = await this.predictions.findOne({ where: { id: predictionId } });
    if (!p) throw new NotFoundException('없는 예감이에요.');
    if (p.status === 'open') {
      const live = await this.bets.count({ where: { predictionId } });
      if (live)
        throw new BadRequestException(
          '아직 진행 중이고 건 달이 있어요. 먼저 취소해서 달을 돌려준 뒤에 지워 주세요.',
        );
    }
    const removed = await this.bets.delete({ predictionId });
    await this.predictions.delete({ id: predictionId });
    return { ok: true, bets: removed.affected ?? 0 };
  }

  async voidPrediction(predictionId: string) {
    const p = await this.predictions.findOne({ where: { id: predictionId } });
    if (!p) throw new NotFoundException('없는 예감이에요.');
    if (p.status === 'settled') throw new BadRequestException('이미 정산했어요.');
    const bets = await this.bets.find({ where: { predictionId } });
    for (const b of bets) {
      if (b.payout != null) continue;
      b.payout = b.amount;
      await this.move(b.telegramId, b.amount, 'refund', p.question.slice(0, 100));
    }
    if (bets.length) await this.bets.save(bets);
    p.status = 'void';
    p.settledAt = new Date();
    await this.predictions.save(p);
    return { ok: true, refunded: bets.length };
  }

  async createPrediction(input: {
    question: string;
    options?: string[];
    optionA?: string;
    optionB?: string;
    closesAt: string | Date;
  }) {
    const closesAt = new Date(input.closesAt);
    if (Number.isNaN(closesAt.getTime()))
      throw new BadRequestException('마감 시각을 확인해 주세요.');
    const options = (input.options?.length
      ? input.options
      : [input.optionA ?? '', input.optionB ?? '']
    )
      .map((o) => String(o ?? '').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, MAX_OPTIONS);
    if (options.length < 2)
      throw new BadRequestException('보기를 2개 넘게 넣어 주세요.');
    return this.predictions.save(
      this.predictions.create({
        question: input.question.trim().slice(0, 200),
        optionA: options[0],
        optionB: options[1],
        options: JSON.stringify(options),
        totals: JSON.stringify(options.map(() => 0)),
        closesAt,
        status: 'open',
      }),
    );
  }

  async updatePrediction(
    id: string,
    patch: Partial<{ question: string; optionA: string; optionB: string; closesAt: string }>,
  ) {
    const p = await this.predictions.findOne({ where: { id } });
    if (!p) throw new NotFoundException('없는 예감이에요.');
    if (patch.question) p.question = patch.question.trim().slice(0, 200);
    if (patch.optionA) p.optionA = patch.optionA.trim().slice(0, 60);
    if (patch.optionB) p.optionB = patch.optionB.trim().slice(0, 60);
    if (patch.closesAt) {
      const d = new Date(patch.closesAt);
      if (!Number.isNaN(d.getTime())) p.closesAt = d;
    }
    return this.predictions.save(p);
  }

  async removePrediction(id: string) {
    const bets = await this.bets.count({ where: { predictionId: id } });
    if (bets) throw new BadRequestException('이미 달을 건 사람이 있어요. 취소(달 돌려주기)를 쓰세요.');
    await this.predictions.delete({ id });
    return { ok: true };
  }

  /** 어드민: 이 예감에 별을 건 회원들 (12/28) */
  async listBets(predictionId: string) {
    const p = await this.predictions.findOne({ where: { id: predictionId } });
    if (!p) throw new NotFoundException('없는 예감이에요.');
    const options = readOptions(p);
    const rows = await this.bets.find({
      where: { predictionId },
      order: { amount: 'DESC' },
    });
    const ids = rows.map((r) => r.telegramId);
    const users = ids.length
      ? await this.users.find({ where: { telegramId: In(ids) } })
      : [];
    const byId = new Map(users.map((u) => [u.telegramId, u]));
    const accounts = ids.length
      ? await this.accounts.find({ where: { telegramId: In(ids) } })
      : [];
    const balances = new Map(accounts.map((a) => [a.telegramId, a.balance]));
    return {
      question: p.question,
      options,
      answer: p.answer == null ? null : sideIndex(p.answer),
      status: p.status,
      items: rows.map((b) => {
        const u = byId.get(b.telegramId);
        return {
          telegramId: b.telegramId,
          name: u?.firstName ?? null,
          username: u?.username ?? null,
          joinedAt: u?.createdAt ?? null,
          isRegistered: Boolean(u?.isRegistered),
          side: sideIndex(b.side),
          amount: b.amount,
          payout: b.payout,
          balanceNow: balances.get(b.telegramId) ?? 0,
          at: b.createdAt,
        };
      }),
    };
  }

  // ---------- 선물 신청 ----------

  async requestGift(telegramId: number) {
    const s = await this.getSettings();
    const acc = await this.account(telegramId);
    if (acc.balance < s.giftThreshold)
      throw new BadRequestException(
        `달 ${s.giftThreshold}개가 되면 신청할 수 있어요. (지금 ${acc.balance}개)`,
      );
    const already = await this.gifts.findOne({ where: { telegramId, status: 'pending' } });
    if (already) throw new BadRequestException('이미 신청이 들어가 있어요.');
    await this.gifts.save(
      this.gifts.create({ telegramId, starsAtRequest: acc.balance, status: 'pending' }),
    );
    return this.me(telegramId);
  }

  /**
   * 회수한 달 (12/31 사장님) — 맞힌 사람이 한 명도 없어 아무에게도 안 나간 달.
   * 따로 쌓아 두지 않고, 정산이 끝난 예감에서 그때그때 세어 보여 준다.
   * 취소(달 돌려주기) 한 예감은 회원에게 돌아갔으니 여기에 안 들어간다.
   */
  async listCollected(limit = 100) {
    const rows = await this.predictions.find({
      where: { status: 'settled' },
      order: { settledAt: 'DESC' },
      take: Math.min(300, Math.max(1, limit)),
    });
    if (!rows.length) return { items: [], total: 0 };
    const bets = await this.bets.find({
      where: { predictionId: In(rows.map((r) => r.id)) },
    });
    const byPrediction = new Map<string, typeof bets>();
    for (const b of bets) {
      const list = byPrediction.get(b.predictionId) ?? [];
      list.push(b);
      byPrediction.set(b.predictionId, list);
    }
    const items: {
      id: string;
      question: string;
      answer: string | null;
      amount: number;
      people: number;
      at: Date | null;
    }[] = [];
    for (const p of rows) {
      const list = byPrediction.get(p.id) ?? [];
      if (!list.length) continue;
      const answer = p.answer;
      // 맞힌 사람이 한 명이라도 있으면 회수가 아니다
      if (answer != null && list.some((b) => b.side === answer)) continue;
      const amount = list.reduce((sum, b) => sum + b.amount, 0);
      if (amount <= 0) continue;
      const options = readOptions(p);
      const idx = answer == null ? -1 : sideIndex(answer);
      items.push({
        id: p.id,
        question: p.question,
        answer: idx >= 0 ? (options[idx] ?? null) : null,
        amount,
        people: new Set(list.map((b) => b.telegramId)).size,
        at: p.settledAt ?? null,
      });
    }
    return { items, total: items.reduce((s, i) => s + i.amount, 0) };
  }

  async listGiftRequests(status = 'pending') {
    const rows = await this.gifts.find({
      where: status === 'all' ? {} : { status },
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const ids = rows.map((r) => r.telegramId);
    const users = ids.length
      ? await this.users.find({ where: { telegramId: In(ids) } })
      : [];
    const byId = new Map(users.map((u) => [u.telegramId, u]));
    const accounts = ids.length
      ? await this.accounts.find({ where: { telegramId: In(ids) } })
      : [];
    const balances = new Map(accounts.map((a) => [a.telegramId, a.balance]));
    return rows.map((r) => ({
      id: r.id,
      telegramId: r.telegramId,
      name: byId.get(r.telegramId)?.firstName ?? null,
      username: byId.get(r.telegramId)?.username ?? null,
      starsAtRequest: r.starsAtRequest,
      balanceNow: balances.get(r.telegramId) ?? 0,
      status: r.status,
      memo: r.memo,
      at: r.createdAt,
      handledAt: r.handledAt,
    }));
  }

  /**
   * 선물 신청 처리 (12/31 사장님: 2번 방식).
   * [처리함] 을 누르면 기준 개수(기본 100)만큼 달을 빼고, 달 내역에 "선물로 사용" 으로 남긴다.
   * [거절] 은 달을 건드리지 않는다. 이미 처리한 신청은 다시 빼지 않는다.
   */
  async handleGift(id: string, status: 'done' | 'rejected', memo?: string) {
    const row = await this.gifts.findOne({ where: { id } });
    if (!row) throw new NotFoundException('없는 신청이에요.');
    if (row.status !== 'pending')
      throw new BadRequestException('이미 처리한 신청이에요.');
    let used = 0;
    if (status === 'done') {
      const s = await this.getSettings();
      const acc = await this.account(row.telegramId);
      used = Math.min(s.giftThreshold, acc.balance);
      if (used > 0)
        await this.move(row.telegramId, -used, 'gift', memo || '선물로 사용');
    }
    row.status = status;
    row.memo = memo?.slice(0, 200) ?? row.memo;
    row.handledAt = new Date();
    await this.gifts.save(row);
    return { ok: true, used };
  }

  // ---------- 어드민: 회원별 달 ----------

  async listMembers(q: string | undefined, limit = 50) {
    const qb = this.accounts
      .createQueryBuilder('a')
      .orderBy('a.balance', 'DESC')
      .take(Math.min(200, Math.max(1, limit)));
    const rows = await qb.getMany();
    const ids = rows.map((r) => r.telegramId);
    const users = ids.length
      ? await this.users.find({ where: { telegramId: In(ids) } })
      : [];
    const byId = new Map(users.map((u) => [u.telegramId, u]));
    const needle = (q ?? '').trim().toLowerCase();
    return rows
      .map((r) => ({
        telegramId: r.telegramId,
        name: byId.get(r.telegramId)?.firstName ?? null,
        username: byId.get(r.telegramId)?.username ?? null,
        balance: r.balance,
        lastDailyDay: r.lastDailyDay,
      }))
      .filter(
        (r) =>
          !needle ||
          String(r.telegramId).includes(needle) ||
          (r.name ?? '').toLowerCase().includes(needle) ||
          (r.username ?? '').toLowerCase().includes(needle),
      );
  }

  /** 어드민이 직접 주거나 거둬들이기 */
  /**
   * 회원에게 달 주기/거두기.
   * 12/31: 숫자 ID 말고 @아이디 로도 찾을 수 있게 했다.
   * 없는 사람에게는 주지 않는다 (예전엔 "0번 회원" 같은 유령 계정이 만들어졌다).
   */
  async grant(who: string | number, amount: number, memo?: string) {
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value === 0)
      throw new BadRequestException('줄 달 개수를 넣어 주세요.');
    const telegramId = await this.findMember(who);
    const balance = await this.move(telegramId, value, 'admin', memo ?? '관리자 지급');
    return { ok: true, balance };
  }

  /**
   * 회원 명부에 없는 달 계정 지우기 (12/31).
   * 예전에 @아이디 를 숫자로 잘못 읽어 생긴 "0번 회원" 같은 유령을 치운다.
   * 진짜 회원의 계정은 지우지 않는다.
   */
  async deleteGhostAccount(telegramId: number) {
    const found = await this.users.findOne({ where: { telegramId } });
    if (found)
      throw new BadRequestException(
        '회원 명부에 있는 사람이에요. 지울 수 없어요.',
      );
    const account = await this.accounts.findOne({ where: { telegramId } });
    if (!account) throw new NotFoundException('그런 달 계정이 없어요.');
    await this.ledger.delete({ telegramId });
    await this.accounts.delete({ telegramId });
    return { ok: true };
  }

  /** "@아이디" 또는 숫자 ID 로 회원 찾기 */
  private async findMember(who: string | number): Promise<number> {
    const raw = String(who ?? '').trim();
    if (!raw) throw new BadRequestException('회원을 넣어 주세요.');
    if (/^[0-9]+$/.test(raw)) {
      const id = Number(raw);
      const found = await this.users.findOne({ where: { telegramId: id } });
      if (!found) throw new BadRequestException(`ID ${id} 인 회원이 없어요.`);
      return id;
    }
    const name = raw.replace(/^@/, '').toLowerCase();
    if (!name) throw new BadRequestException('회원을 넣어 주세요.');
    const rows = await this.users
      .createQueryBuilder('u')
      .where('LOWER(u.username) = :name', { name })
      .limit(2)
      .getMany();
    if (!rows.length)
      throw new BadRequestException(`@${name} 인 회원을 못 찾았어요.`);
    if (rows.length > 1)
      throw new BadRequestException(
        `@${name} 로 찾은 회원이 여럿이에요. 숫자 ID 로 넣어 주세요.`,
      );
    return rows[0].telegramId;
  }
}
