import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { Channel, ChannelStatus, LinkType } from '../channels/channel.entity';
import { isAdminOnlyCategory } from '../channels/auto-expose.logic';
import { PromoJoinAttempt } from './promo-join-attempt.entity';
import {
  classifyJoinError,
  isJoinDue,
  PROMO_JOIN_DAILY_DEFAULT,
  PROMO_JOIN_DAILY_LIMIT,
} from './promo-join.logic';
import { isPromoActiveHour, kstDayStart } from './promo-rules.logic';
import { PromoTarget } from './promo-target.entity';
import {
  PromoAccount,
  PromoTelegramService,
  PROMO_ACCOUNTS,
} from './promo-telegram.service';
import { PromoService } from './promo.service';

const KEY = {
  enabled: 'promo.joinEnabled',
  daily: 'promo.joinDaily',
  pausedUntil: 'promo.joinPausedUntil',
  pauseReason: 'promo.joinPauseReason',
} as const;

/** 가입 멈춤은 계정마다 따로(1번은 예전 키 그대로) */
function joinPauseKeys(account: PromoAccount) {
  const suffix = account === 1 ? '' : `.${account}`;
  return {
    until: `${KEY.pausedUntil}${suffix}`,
    reason: `${KEY.pauseReason}${suffix}`,
  };
}
const ALL_KEYS = [
  KEY.enabled,
  KEY.daily,
  ...PROMO_ACCOUNTS.flatMap((a) => {
    const k = joinPauseKeys(a);
    return [k.until, k.reason];
  }),
];

/** 홍보방으로 보는 카테고리 */
const PROMO_CATEGORY = '홍보';

export type PromoJoinSettings = {
  enabled: boolean;
  daily: number;
  pausedUntil: string | null;
  pauseReason: string | null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 홍보 계정 자동 가입: 우리 DB 의 "홍보" 카테고리 공개 그룹에 하루 몇 곳씩 천천히 들어간다.
 * 들어가면 홍보할 방 목록에 꺼진 상태로 추가된다(규칙 확인 후 켠다).
 * 텔레그램이 경고하면 가입만 멈춘다(글 올리기와 따로).
 */
@Injectable()
export class PromoJoinService {
  private readonly logger = new Logger(PromoJoinService.name);
  private joining = false;
  private readonly jitterMin = new Map<PromoAccount, number>();

  constructor(
    @InjectRepository(PromoJoinAttempt)
    private readonly attempts: Repository<PromoJoinAttempt>,
    @InjectRepository(AppSetting)
    private readonly settingRepo: Repository<AppSetting>,
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    @InjectRepository(PromoTarget)
    private readonly targets: Repository<PromoTarget>,
    private readonly telegram: PromoTelegramService,
    private readonly promo: PromoService,
  ) {}

  private async settingMap(): Promise<Map<string, string>> {
    const rows = await this.settingRepo.find({ where: { key: In(ALL_KEYS) } });
    return new Map(rows.map((r) => [r.key, r.value]));
  }

  private pauseOf(m: Map<string, string>, account: PromoAccount) {
    const k = joinPauseKeys(account);
    const until = m.get(k.until) || null;
    if (!until || new Date(until).getTime() <= Date.now())
      return { pausedUntil: null, pauseReason: null };
    return { pausedUntil: until, pauseReason: m.get(k.reason) ?? null };
  }

  /** 하루 가입 수는 계정마다 이만큼. 멈춤은 1번 계정 기준(예전 화면용) */
  async getSettings(account: PromoAccount = 1): Promise<PromoJoinSettings> {
    const m = await this.settingMap();
    const pause = this.pauseOf(m, account);
    const daily = Math.floor(Number(m.get(KEY.daily)));
    return {
      enabled: m.get(KEY.enabled) === '1',
      daily:
        Number.isFinite(daily) && daily >= 1
          ? Math.min(PROMO_JOIN_DAILY_LIMIT, daily)
          : PROMO_JOIN_DAILY_DEFAULT,
      pausedUntil: pause.pausedUntil,
      pauseReason: pause.pauseReason,
    };
  }

  private async set(key: string, value: string) {
    await this.settingRepo.save({ key, value: value.slice(0, 500) });
  }

  async updateSettings(patch: {
    enabled?: boolean;
    daily?: number;
    resume?: boolean;
    account?: number;
  }) {
    if (typeof patch.enabled === 'boolean')
      await this.set(KEY.enabled, patch.enabled ? '1' : '0');
    if (patch.daily !== undefined) {
      const n = Math.min(
        PROMO_JOIN_DAILY_LIMIT,
        Math.max(
          1,
          Math.floor(Number(patch.daily)) || PROMO_JOIN_DAILY_DEFAULT,
        ),
      );
      await this.set(KEY.daily, String(n));
    }
    if (patch.resume) {
      for (const a of PROMO_ACCOUNTS) {
        if (patch.account != null && a !== Number(patch.account)) continue;
        await this.set(joinPauseKeys(a).until, '');
        await this.set(joinPauseKeys(a).reason, '');
      }
    }
    return this.getStatus();
  }

  private async pause(ms: number, reason: string, account: PromoAccount) {
    const k = joinPauseKeys(account);
    await this.set(k.until, new Date(Date.now() + ms).toISOString());
    await this.set(k.reason, reason);
    this.logger.warn(`홍보 ${account}번 자동 가입 멈춤 (${reason})`);
  }

  /** 아직 시도 안 한 홍보 카테고리 공개 그룹 (회원 많은 순) */
  private async candidates(limit: number): Promise<Channel[]> {
    const tried = new Set(
      (await this.attempts.find({ select: ['channelId'] })).map(
        (a) => a.channelId,
      ),
    );
    const joinedNames = new Set(
      (
        await this.targets.find({
          select: ['username'],
          where: { username: Not(IsNull()) },
        })
      )
        .map((t) => (t.username ?? '').toLowerCase())
        .filter(Boolean),
    );
    const rows = await this.channels.find({
      where: {
        status: ChannelStatus.ACTIVE,
        linkType: LinkType.GROUP,
        category: PROMO_CATEGORY,
        username: Not(IsNull()),
      },
      order: { memberCount: 'DESC' },
      take: 400,
    });
    return rows
      .filter(
        (c) =>
          !tried.has(c.id) &&
          !joinedNames.has((c.username ?? '').toLowerCase()) &&
          !isAdminOnlyCategory(c.category) &&
          !['invalid', 'gone', 'merged', 'restricted'].includes(
            c.collectStatus ?? '',
          ),
      )
      .slice(0, limit);
  }

  private async joinsToday(account?: PromoAccount): Promise<number> {
    return this.attempts.count({
      where: {
        attemptedAt: MoreThanOrEqual(kstDayStart(Date.now())),
        ...(account ? { account } : {}),
      },
    });
  }

  async getStatus() {
    const settings = await this.getSettings();
    const m = await this.settingMap();
    const connected = this.telegram.configuredAccounts();
    const accounts = await Promise.all(
      PROMO_ACCOUNTS.filter((a) => connected.includes(a)).map(async (slot) => ({
        slot,
        today: await this.joinsToday(slot),
        joined: await this.attempts.count({
          where: { account: slot, status: 'joined' },
        }),
        ...this.pauseOf(m, slot),
      })),
    );
    const [today, joined, requested, failed, left, recent] = await Promise.all([
      this.joinsToday(),
      this.attempts.count({ where: { status: 'joined' } }),
      this.attempts.count({ where: { status: 'requested' } }),
      this.attempts.count({ where: { status: 'failed' } }),
      this.candidates(1000).then((r) => r.length),
      this.attempts.find({ order: { attemptedAt: 'DESC' }, take: 15 }),
    ]);
    return {
      settings,
      today,
      totals: { joined, requested, failed },
      candidatesLeft: left,
      accounts,
      recent: recent.map((a) => ({
        account: a.account ?? 1,
        title: a.title,
        username: a.username,
        status: a.status,
        error: a.error,
        attemptedAt: a.attemptedAt,
      })),
    };
  }

  /** 15분마다: 조건이 맞으면 계정마다 한 곳 가입 */
  @Cron('*/15 * * * *')
  async tick(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || !this.telegram.isConfigured())
      return;
    const settings = await this.getSettings().catch(() => null);
    if (!settings?.enabled) return;
    const promoSettings = await this.promo.getSettings().catch(() => null);
    if (
      promoSettings &&
      !isPromoActiveHour(
        Date.now(),
        promoSettings.hourStart,
        promoSettings.hourEnd,
      )
    )
      return;
    const m = await this.settingMap();
    for (const account of this.telegram.configuredAccounts()) {
      if (this.pauseOf(m, account).pausedUntil) continue;
      const last = await this.attempts.findOne({
        where: { account },
        order: { attemptedAt: 'DESC' },
      });
      if (!this.jitterMin.has(account))
        this.jitterMin.set(account, Math.floor(Math.random() * 30));
      const due = isJoinDue({
        nowMs: Date.now(),
        lastJoinAtMs: last ? new Date(last.attemptedAt).getTime() : null,
        joinsToday: await this.joinsToday(account),
        dailyLimit: settings.daily,
        jitterMin: this.jitterMin.get(account) ?? 0,
      });
      if (!due) continue;
      await sleep(Math.floor(Math.random() * 300_000));
      await this.joinNext(account).catch((e: unknown) =>
        this.logger.warn(
          `홍보 ${account}번 자동 가입 실패: ${e instanceof Error ? e.message : String(e)}`,
        ),
      );
    }
  }

  /** 다음 한 곳 가입 (어드민 [지금 1곳 가입] 도 이것. 하루 한도·멈춤은 지킨다) */
  async joinNext(
    account?: PromoAccount,
  ): Promise<{ ok: boolean; message: string }> {
    if (!this.telegram.isConfigured())
      return { ok: false, message: '홍보 계정이 연결되지 않았어요.' };
    if (this.joining) return { ok: false, message: '이미 가입하는 중이에요.' };
    // 계정 번호가 없으면(어드민 [지금 1곳 가입]) 멈춤 아니고 한도 남은 계정 중 오늘 덜 들어간 계정
    const list = account ? [account] : this.telegram.configuredAccounts();
    let chosen: PromoAccount | null = null;
    let why = '';
    let best = Infinity;
    for (const a of list) {
      if (!this.telegram.isConfigured(a)) {
        why = `${a}번 계정이 연결되지 않았어요.`;
        continue;
      }
      const st = await this.getSettings(a);
      if (st.pausedUntil) {
        why = `가입 멈춤 중: ${st.pauseReason ?? ''}`;
        continue;
      }
      const n = await this.joinsToday(a);
      if (n >= st.daily) {
        why = `오늘 가입 한도(${st.daily}곳)를 다 썼어요.`;
        continue;
      }
      if (n < best) {
        best = n;
        chosen = a;
      }
    }
    if (!chosen)
      return { ok: false, message: why || '가입할 수 있는 계정이 없어요.' };
    const acc: PromoAccount = chosen;
    this.joining = true;
    try {
      const [room] = await this.candidates(1);
      if (!room) return { ok: false, message: '가입할 홍보방 후보가 없어요.' };
      const username = (room.username ?? '').replace(/^@/, '');
      const base = {
        account: acc,
        channelId: room.id,
        username: username.slice(0, 64),
        title: (room.title ?? username).slice(0, 200),
        attemptedAt: new Date(),
      };
      this.jitterMin.set(acc, Math.floor(Math.random() * 30));
      try {
        await this.telegram.joinPublicGroup(username, acc);
        await this.attempts.save({ ...base, status: 'joined', error: null });
        // 들어간 방을 홍보할 방 목록에 넣는다(꺼진 상태)
        await sleep(3000);
        await this.promo.syncTargets(acc).catch(() => undefined);
        return {
          ok: true,
          message: `${acc}번 계정이 "${base.title}" 에 들어갔어요.`,
        };
      } catch (error) {
        const e = classifyJoinError(error);
        if (e.kind === 'requested') {
          await this.attempts.save({
            ...base,
            status: 'requested',
            error: '가입 신청(승인 대기)',
          });
          return {
            ok: true,
            message: `"${base.title}" 은 승인제라 가입 신청했어요.`,
          };
        }
        if (e.kind === 'skip' || e.kind === 'other') {
          await this.attempts.save({
            ...base,
            status: 'failed',
            error: e.code.slice(0, 120),
          });
          return {
            ok: false,
            message: `"${base.title}" 은 못 들어갔어요 (${e.code}).`,
          };
        }
        // 계정 쪽 문제: 이 방은 기록하지 않고(나중에 다시) 가입을 멈춘다
        if (e.kind === 'flood')
          await this.pause(
            Math.max(3600, (e.seconds ?? 3600) * 1.5) * 1000,
            `텔레그램 대기 요청 (${e.code})`,
            acc,
          );
        else if (e.kind === 'too_many') {
          // 이 계정만 오래 멈춘다(다른 계정은 계속 가입)
          await this.pause(
            30 * 86_400_000,
            '들어갈 수 있는 방 수 한도에 닿음 (CHANNELS_TOO_MUCH)',
            acc,
          );
        } else if (e.kind === 'limited')
          await this.pause(48 * 3_600_000, `계정 제한 (${e.code})`, acc);
        else await this.pause(24 * 3_600_000, `로그인 문제 (${e.code})`, acc);
        return { ok: false, message: `가입을 멈췄어요: ${e.code}` };
      }
    } finally {
      this.joining = false;
    }
  }
}
