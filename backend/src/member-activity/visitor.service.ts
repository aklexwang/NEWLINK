import { markBlockedDirty } from '../security/blocked-ids';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { AlertBotService } from '../alert-bot/alert-bot.service';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { kstDay } from '../security/detail-quota.logic';
import { Visitor } from './visitor.entity';
import { VisitorDaily } from './visitor-daily.entity';
import { VisitorIp } from './visitor-ip.entity';
import { GeoIpService } from './geoip.service';
import { AppSetting } from '../ads/app-setting.entity';
import { VisitorDay } from './visitor-day.entity';

const VISIT_SESSION_GAP_MS = 30 * 60 * 1000;
/** 방문 체크에서 뺄 사람(관리자). app_settings 에 [{id, name}] */
const EXCLUDED_KEY = 'visitors.excluded';
/** 하루 요약을 마지막으로 보낸 날 (YYYY-MM-DD) */
const SUMMARY_SENT_KEY = 'alert.summarySentDay';

export type ExcludedVisitor = { id: number; name: string | null };

export const VISITOR_RETENTION_DAYS = 90;

export type VisitorInfo = {
  id: number;
  firstName: string | null;
  username: string | null;
  languageCode?: string | null;
  isPremium?: boolean;
};

/** 미니앱 방문자 기록: 사람마다 하루 한 번만 DB 에 쓴다 (서버 메모리로 거름) */
@Injectable()
export class VisitorService {
  private readonly logger = new Logger(VisitorService.name);
  private day = '';
  private readonly seenToday = new Set<number>();

  constructor(
    @InjectRepository(Visitor)
    private readonly repo: Repository<Visitor>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(VisitorDaily)
    private readonly daily: Repository<VisitorDaily>,
    @InjectRepository(VisitorIp)
    private readonly ips: Repository<VisitorIp>,
    @Optional() private readonly alert?: AlertBotService,
    @Optional() private readonly geo?: GeoIpService,
    @Optional()
    @InjectRepository(AppSetting)
    private readonly settings?: Repository<AppSetting>,
    @Optional()
    @InjectRepository(VisitorDay)
    private readonly days?: Repository<VisitorDay>,
  ) {
    void this.loadExcluded();
  }

  /** 방문 체크 제외(관리자): 환경변수 TELEGRAM_ADMIN_IDS + 어드민에서 고른 사람 */
  private excluded: ExcludedVisitor[] = [];
  private excludedIds = new Set<number>(envAdminIds());

  private async loadExcluded(): Promise<void> {
    try {
      const row = await this.settings?.findOne({
        where: { key: EXCLUDED_KEY },
      });
      const parsed: unknown = row?.value ? JSON.parse(row.value) : [];
      this.excluded = Array.isArray(parsed)
        ? parsed
            .map((x: { id?: unknown; name?: unknown }) => ({
              id: Number(x?.id),
              name: typeof x?.name === 'string' ? x.name : null,
            }))
            .filter((x) => Number.isFinite(x.id) && x.id > 0)
        : [];
    } catch {
      this.excluded = [];
    }
    this.excludedIds = new Set([
      ...envAdminIds(),
      ...this.excluded.map((x) => x.id),
    ]);
  }

  isExcluded(id: number): boolean {
    return this.excludedIds.has(Number(id));
  }

  excludedList(): ExcludedVisitor[] {
    return this.excluded;
  }

  /**
   * 어드민: 이 사람을 방문 체크에서 빼기/다시 넣기.
   * 빼면 지금까지 쌓인 방문·IP 기록도 지우고, 오늘 방문자 수에서도 뺀다.
   */
  async setExcluded(id: number, on: boolean): Promise<ExcludedVisitor[]> {
    if (!this.settings) return this.excluded;
    await this.loadExcluded();
    const tid = Number(id);
    if (on) {
      if (!this.excluded.some((x) => x.id === tid)) {
        const row = await this.repo.findOneBy({ telegramId: tid });
        const name =
          [row?.firstName, row?.username ? `@${row.username}` : null]
            .filter(Boolean)
            .join(' ') || null;
        this.excluded.push({ id: tid, name });
        if (row) {
          const today = kstDay();
          if (row.lastDay === today) {
            const firstToday =
              kstDay(new Date(row.firstSeenAt).getTime()) === today;
            await this.daily
              .createQueryBuilder()
              .update(VisitorDaily)
              .set({
                visitors: () => 'GREATEST(visitors - 1, 0)',
                ...(firstToday
                  ? { newVisitors: () => 'GREATEST(new_visitors - 1, 0)' }
                  : {}),
              })
              .where('day = :today', { today })
              .execute();
          }
          await this.repo.delete({ telegramId: tid });
        }
        await this.ips.delete({ telegramId: tid });
      }
    } else {
      this.excluded = this.excluded.filter((x) => x.id !== tid);
    }
    await this.settings.save({
      key: EXCLUDED_KEY,
      value: JSON.stringify(this.excluded),
    });
    this.seenToday.delete(tid);
    this.lastCountedAt.delete(tid);
    await this.loadExcluded();
    return this.excluded;
  }

  /** 방문 횟수: 사람마다 마지막으로 1회 센 시각. 30분 넘게 비면 새 방문 */
  private readonly lastCountedAt = new Map<number, number>();

  private countVisit(id: number) {
    const now = Date.now();
    const last = this.lastCountedAt.get(id);
    if (last && now - last < VISIT_SESSION_GAP_MS) {
      this.lastCountedAt.set(id, now);
      return;
    }
    if (this.lastCountedAt.size > 20000) {
      for (const [k, at] of this.lastCountedAt)
        if (now - at >= VISIT_SESSION_GAP_MS) this.lastCountedAt.delete(k);
    }
    this.lastCountedAt.set(id, now);
    void this.bumpDay(id).catch(() => undefined);
    // 오늘 첫 방문은 upsert 가 같이 센다(새 사람은 1 로 시작). 그 뒤 새 방문만 여기서 +1
    if (this.seenToday.has(id))
      void this.repo
        .increment({ telegramId: id }, 'visitCount', 1)
        .catch(() => undefined);
  }

  /** 사람별·날짜별 방문 기록: 새 방문(30분 넘게 쉬었다 옴)마다 그날 줄 +1 */
  private async bumpDay(id: number): Promise<void> {
    if (!this.days) return;
    const day = kstDay();
    const now = new Date();
    const sqlite = String(this.days.manager.connection.options.type).includes(
      'sqlite',
    );
    if (sqlite) {
      await this.days.query(
        `INSERT INTO visitor_days (telegram_id, day, visits, first_at, last_at) VALUES (?, ?, 1, ?, ?)
         ON CONFLICT (telegram_id, day) DO UPDATE SET visits = visitor_days.visits + 1, last_at = excluded.last_at`,
        [id, day, now.toISOString(), now.toISOString()],
      );
      return;
    }
    await this.days.query(
      `INSERT INTO visitor_days (telegram_id, day, visits, first_at, last_at) VALUES ($1, $2, 1, $3, $3)
       ON CONFLICT (telegram_id, day) DO UPDATE SET visits = visitor_days.visits + 1, last_at = EXCLUDED.last_at`,
      [id, day, now],
    );
  }

  /**
   * 어드민 '날짜별 검색': 그날 들어온 사람(방문 횟수 포함) + 그날 가입한 회원.
   * 날짜별 기록은 12/9 부터 정확하고, 그 전 날짜는 첫 방문·마지막 방문 날만 남아 있다.
   */
  async byDay(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = kstDay();
    const dayRows = this.days ? await this.days.find({ where: { day } }) : [];
    const visitsMap = new Map(dayRows.map((r) => [Number(r.telegramId), r]));
    const ids = [...visitsMap.keys()].filter((id) => !this.excludedIds.has(id));
    const base = ids.length
      ? await this.list(5000, { ids })
      : {
          total: 0,
          last7d: 0,
          today: 0,
          items: [] as Awaited<ReturnType<VisitorService['list']>>['items'],
        };
    const start = new Date(`${day}T00:00:00+09:00`);
    const end = new Date(start.getTime() + 86_400_000);
    const signups = await this.users.find({
      where: { createdAt: Between(start, end) },
      select: ['telegramId', 'firstName', 'username', 'createdAt'],
      order: { createdAt: 'DESC' },
    });
    return {
      day,
      visitorCount: base.items.length,
      items: base.items
        .map((it) => {
          const d = visitsMap.get(Number(it.telegramId));
          return {
            ...it,
            dayVisits: d?.visits ?? 1,
            dayFirstAt: d?.firstAt ?? null,
            dayLastAt: d?.lastAt ?? null,
          };
        })
        .sort(
          (a, b) =>
            new Date(b.dayLastAt ?? 0).getTime() -
            new Date(a.dayLastAt ?? 0).getTime(),
        ),
      signups: signups.map((u) => ({
        telegramId: Number(u.telegramId),
        firstName: u.firstName,
        username: u.username,
        createdAt: u.createdAt,
      })),
    };
  }

  /** 어드민 회원 목록용: 사람별 방문 횟수·날 수·마지막 방문 */
  async statsFor(ids: number[]) {
    const out: Record<
      string,
      { visitCount: number; visitDays: number; lastSeenAt: Date }
    > = {};
    for (let i = 0; i < ids.length; i += 500) {
      const rows = await this.repo.find({
        where: { telegramId: In(ids.slice(i, i + 500)) },
        select: ['telegramId', 'visitCount', 'visitDays', 'lastSeenAt'],
      });
      for (const r of rows)
        out[String(r.telegramId)] = {
          visitCount: r.visitCount,
          visitDays: r.visitDays,
          lastSeenAt: r.lastSeenAt,
        };
    }
    return out;
  }

  /** 오늘 이미 적은 (사람, IP) 짝 — IP 가 바뀌면 새로 적는다 */
  private readonly seenIpToday = new Set<string>();

  private async upsertIp(id: number, ip: string, today: string) {
    const now = new Date();
    const row = await this.ips.findOneBy({ telegramId: id, ip });
    if (!row) {
      const geo = this.geo?.lookup(ip);
      await this.ips.insert({
        telegramId: id,
        ip,
        country: geo?.country ? geo.country.slice(0, 2) : null,
        city: geo?.city ? geo.city.slice(0, 60) : null,
        firstSeenAt: now,
        lastSeenAt: now,
        visitDays: 1,
        lastDay: today,
      });
      return;
    }
    await this.ips.update(
      { telegramId: id, ip },
      {
        lastSeenAt: now,
        visitDays: row.lastDay === today ? row.visitDays : row.visitDays + 1,
        lastDay: today,
      },
    );
  }

  /** 그날 방문자 수 +1 (처음 온 사람이면 신규도 +1) */
  private async bumpDaily(today: string, isNew: boolean) {
    const res = await this.daily
      .createQueryBuilder()
      .update(VisitorDaily)
      .set({
        visitors: () => 'visitors + 1',
        ...(isNew ? { newVisitors: () => 'new_visitors + 1' } : {}),
      })
      .where('day = :today', { today })
      .execute();
    if (!res.affected) {
      try {
        await this.daily.insert({
          day: today,
          visitors: 1,
          newVisitors: isNew ? 1 : 0,
        });
      } catch {
        // 같은 순간 다른 요청이 먼저 만들었으면 다시 더한다
        await this.daily.increment({ day: today }, 'visitors', 1);
        if (isNew) await this.daily.increment({ day: today }, 'newVisitors', 1);
      }
    }
  }

  /** 문지기에서 서명 확인된 요청마다 부른다. 실패해도 요청에는 영향 없음 */
  noteVisit(info: VisitorInfo, rawIp?: string | null): void {
    // 관리자는 방문 체크에서 뺀다
    if (this.excludedIds.has(Number(info.id))) return;
    const today = kstDay();
    if (today !== this.day) {
      this.day = today;
      this.seenToday.clear();
      this.seenIpToday.clear();
    }
    // 접속 IP: 하루에 (사람, IP) 짝마다 한 번. IP 가 바뀌면 그날도 새 줄로 남는다
    const ip = (rawIp ?? '')
      .replace(/^::ffff:/, '')
      .trim()
      .slice(0, 45);
    if (ip) {
      const key = `${info.id}|${ip}`;
      if (!this.seenIpToday.has(key)) {
        this.seenIpToday.add(key);
        void this.upsertIp(info.id, ip, today).catch(() => {
          this.seenIpToday.delete(key);
        });
      }
    }
    this.countVisit(info.id);
    if (this.seenToday.has(info.id)) return;
    this.seenToday.add(info.id);
    void this.upsert(info, today).catch((error: unknown) => {
      this.seenToday.delete(info.id);
      this.logger.warn(
        `방문 기록 실패: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }

  private async upsert(info: VisitorInfo, today: string) {
    const now = new Date();
    const clip = (v: string | null | undefined, n: number) =>
      v ? v.slice(0, n) : null;
    const row = await this.repo.findOneBy({ telegramId: info.id });
    if (!row) {
      await this.repo.insert({
        telegramId: info.id,
        firstName: clip(info.firstName, 100),
        username: clip(info.username, 100),
        languageCode: clip(info.languageCode, 10),
        isPremium: Boolean(info.isPremium),
        firstSeenAt: now,
        lastSeenAt: now,
        visitDays: 1,
        visitCount: 1,
        lastDay: today,
      });
      await this.bumpDaily(today, true);
      this.alert?.noteNewVisitor({
        id: info.id,
        firstName: info.firstName,
        username: info.username,
      });
      return;
    }
    if (row.lastDay !== today) await this.bumpDaily(today, false);
    await this.repo.update(
      { telegramId: info.id },
      {
        firstName: clip(info.firstName, 100) ?? row.firstName,
        username: clip(info.username, 100),
        languageCode: clip(info.languageCode, 10) ?? row.languageCode,
        isPremium: Boolean(info.isPremium),
        lastSeenAt: now,
        visitDays: row.lastDay === today ? row.visitDays : row.visitDays + 1,
        visitCount: (row.visitCount ?? 0) + 1,
        lastDay: today,
      },
    );
  }

  /** 어드민: 최근 방문자 (회원 여부 표시), 오늘·7일·전체 수 */
  async list(limit = 300, opts?: { todayOnly?: boolean; ids?: number[] }) {
    const rows = await this.repo.find({
      // 금일 접속자: 한국 날짜로 오늘 들어온 사람 전부 / ids: 날짜별 검색에서 고른 사람들
      where: opts?.ids
        ? { telegramId: In(opts.ids) }
        : opts?.todayOnly
          ? { lastDay: kstDay() }
          : undefined,
      order: { lastSeenAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), opts?.todayOnly ? 5000 : 1000),
    });
    const ids = rows.map((r) => r.telegramId);
    const members = ids.length
      ? await this.users.find({
          where: { telegramId: In(ids) },
          select: ['telegramId', 'isBlocked', 'isAdvertiser'],
        })
      : [];
    const memberMap = new Map(members.map((m) => [Number(m.telegramId), m]));
    const ipRows = ids.length
      ? await this.ips.find({
          where: { telegramId: In(ids) },
          order: { lastSeenAt: 'DESC' },
        })
      : [];
    const ipByUser = new Map<number, VisitorIp[]>();
    for (const r of ipRows) {
      const list = ipByUser.get(Number(r.telegramId)) ?? [];
      list.push(r);
      ipByUser.set(Number(r.telegramId), list);
    }
    // 같은 IP 를 쓰는 다른 계정 수 (최근 IP 기준)
    const lastIps = [...new Set([...ipByUser.values()].map((l) => l[0].ip))];
    const sharers = lastIps.length
      ? await this.ips
          .createQueryBuilder('v')
          .select('v.ip', 'ip')
          .addSelect('COUNT(DISTINCT v.telegram_id)', 'n')
          .where('v.ip IN (:...ips)', { ips: lastIps })
          .groupBy('v.ip')
          .getRawMany<{ ip: string; n: string }>()
      : [];
    const shareMap = new Map(sharers.map((r) => [r.ip, Number(r.n)]));
    const today = kstDay();
    const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [total, last7d, todayCount, todayRows] = await Promise.all([
      this.repo.count(),
      this.repo.count({ where: { lastSeenAt: MoreThanOrEqual(since7) } }),
      this.repo.count({ where: { lastDay: today } }),
      // 12/21: 오늘 접속자를 회원/비회원으로 나눠 센다
      this.repo.find({ where: { lastDay: today }, select: ['telegramId'] }),
    ]);
    const todayIds = todayRows.map((r) => Number(r.telegramId));
    const todayMembers = todayIds.length
      ? await this.users.count({ where: { telegramId: In(todayIds) } })
      : 0;
    return {
      total,
      last7d,
      today: todayCount,
      todayMembers,
      todayGuests: Math.max(0, todayCount - todayMembers),
      items: rows.map((r) => {
        const m = memberMap.get(Number(r.telegramId));
        return {
          telegramId: r.telegramId,
          firstName: r.firstName,
          username: r.username,
          languageCode: r.languageCode,
          isPremium: r.isPremium,
          firstSeenAt: r.firstSeenAt,
          lastSeenAt: r.lastSeenAt,
          visitDays: r.visitDays,
          visitCount: r.visitCount,
          lastIp: ipByUser.get(Number(r.telegramId))?.[0]?.ip ?? null,
          lastCountry: ipByUser.get(Number(r.telegramId))?.[0]?.country ?? null,
          ipCount: ipByUser.get(Number(r.telegramId))?.length ?? 0,
          sameIpAccounts: Math.max(
            0,
            (shareMap.get(ipByUser.get(Number(r.telegramId))?.[0]?.ip ?? '') ??
              1) - 1,
          ),
          // 회원 = 텔레그램으로 로그인해 회원 목록(users)에 있는 사람 (지갑 등록 여부와 무관)
          isMember: Boolean(m),
          isAdvertiser: Boolean(m?.isAdvertiser),
          isBlocked: Boolean(m?.isBlocked) || Boolean(r.isBlocked),
          visitorBlocked: Boolean(r.isBlocked),
        };
      }),
    };
  }

  /**
   * 어드민: 날짜별 방문자 (최근 n일).
   * 방문자 수는 이 기능을 켠 날부터 쌓이고, 신규 방문자는 90일 보관된 첫 방문일로도 채운다.
   */
  async dailyStats(days = 30) {
    const n = Math.min(Math.max(days, 1), 90);
    const list: string[] = [];
    for (let i = n - 1; i >= 0; i -= 1)
      list.push(kstDay(Date.now() - i * 86_400_000));
    const rows = await this.daily.find({ where: { day: In(list) } });
    const byDay = new Map(rows.map((r) => [r.day, r]));
    // 첫 방문일(90일 보관) → 날짜별 신규
    const since = new Date(Date.now() - n * 86_400_000);
    const firsts = await this.repo.find({
      select: ['firstSeenAt'],
      where: { firstSeenAt: MoreThanOrEqual(since) },
    });
    const newByDay = new Map<string, number>();
    for (const f of firsts) {
      const d = kstDay(new Date(f.firstSeenAt).getTime());
      newByDay.set(d, (newByDay.get(d) ?? 0) + 1);
    }
    const members = await this.users.find({
      select: ['createdAt'],
      where: { createdAt: MoreThanOrEqual(since) },
    });
    const signByDay = new Map<string, number>();
    for (const m of members) {
      const d = kstDay(new Date(m.createdAt).getTime());
      signByDay.set(d, (signByDay.get(d) ?? 0) + 1);
    }
    return list.map((day) => ({
      day,
      visitors: byDay.get(day)?.visitors ?? null,
      newVisitors: Math.max(
        byDay.get(day)?.newVisitors ?? 0,
        newByDay.get(day) ?? 0,
      ),
      signups: signByDay.get(day) ?? 0,
    }));
  }

  /**
   * 밤 11시: 오늘 요약을 알림 봇으로.
   * 11시~자정 사이 10분마다, 그리고 자정~새벽 1시엔 어제 것을 확인해서 아직 못 보냈으면 다시 보낸다
   * (보낸 날은 app_settings 'alert.summarySentDay' 에 기록 → 두 번 가지 않음)
   */
  @Cron('*/10 23,0 * * *', { timeZone: 'Asia/Seoul' })
  async dailySummaryTick(): Promise<void> {
    const now = Date.now();
    const kstHour = new Date(now + 9 * 3600_000).getUTCHours();
    const day = kstHour === 0 ? kstDay(now - 3600_000 * 2) : kstDay(now);
    await this.dailySummary(day, { onlyIfUnsent: true });
  }

  async dailySummary(
    day?: string,
    opts: { onlyIfUnsent?: boolean } = {},
  ): Promise<void> {
    if (!this.alert?.isConfigured()) return;
    const rows = await this.dailyStats(3);
    const today = day ? rows.find((r) => r.day === day) : rows[rows.length - 1];
    if (!today) return;
    if (opts.onlyIfUnsent && this.settings) {
      const sent = await this.settings
        .findOne({ where: { key: SUMMARY_SENT_KEY } })
        .catch(() => null);
      if (sent?.value && sent.value >= today.day) return;
    }
    const visitors = today.visitors ?? 0;
    const returning = Math.max(0, visitors - today.newVisitors);
    const ok = await this.alert.send(
      `📊 TeleLink 오늘 요약 (${today.day})\n\n🆕 신규 방문자 ${today.newVisitors}명\n🔁 재방문자 ${returning}명\n✅ 가입 ${today.signups}명\n👀 전체 방문 ${visitors}명`,
    );
    if (ok && this.settings)
      await this.settings
        .save({ key: SUMMARY_SENT_KEY, value: today.day })
        .catch(() => undefined);
  }

  /** 어드민: 한 사람의 IP 기록 전부 (최근 순) + IP 마다 같이 쓴 다른 계정 */
  async ipHistory(telegramId: number) {
    const rows = await this.ips.find({
      where: { telegramId },
      order: { lastSeenAt: 'DESC' },
    });
    const ips = rows.map((r) => r.ip);
    const others = ips.length
      ? await this.ips.find({
          where: { ip: In(ips) },
          select: ['ip', 'telegramId'],
        })
      : [];
    const otherIds = [
      ...new Set(
        others
          .map((o) => Number(o.telegramId))
          .filter((id) => id !== Number(telegramId)),
      ),
    ];
    const people = otherIds.length
      ? await this.repo.find({
          where: { telegramId: In(otherIds) },
          select: ['telegramId', 'firstName', 'username'],
        })
      : [];
    const personMap = new Map(people.map((p) => [Number(p.telegramId), p]));
    return rows.map((r) => {
      // 지금 쓰는 위치 DB 로 다시 찾는다 (MaxMind 로 바뀌면 예전 줄도 더 정확해짐)
      const g = this.geo?.lookup(r.ip);
      return {
        ip: r.ip,
        country: g?.country ?? r.country,
        city: g?.city ?? r.city,
        lat: g?.lat ?? null,
        lng: g?.lng ?? null,
        radiusKm: g?.radiusKm ?? null,
        geoSource: g?.source ?? null,
        firstSeenAt: r.firstSeenAt,
        lastSeenAt: r.lastSeenAt,
        visitDays: r.visitDays,
        sharedWith: others
          .filter(
            (o) => o.ip === r.ip && Number(o.telegramId) !== Number(telegramId),
          )
          .map((o) => {
            const p = personMap.get(Number(o.telegramId));
            return {
              telegramId: Number(o.telegramId),
              firstName: p?.firstName ?? null,
              username: p?.username ?? null,
            };
          }),
      };
    });
  }

  /** 방문자 차단/해제 (회원이 아니어도). 미니앱 문지기가 1분 안에(바로) 반영 */
  async setBlocked(telegramId: number, blocked: boolean): Promise<boolean> {
    const result = await this.repo.update(
      { telegramId },
      { isBlocked: blocked },
    );
    markBlockedDirty();
    return (result.affected ?? 0) > 0;
  }

  /** 마지막 방문 후 90일 지난 방문자 기록 삭제 */
  @Cron('45 4 * * *', { timeZone: 'Asia/Seoul' })
  async prune(): Promise<number> {
    const cutoff = new Date(
      Date.now() - VISITOR_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    // 차단한 방문자는 오래 안 와도 지우지 않는다 (지우면 차단이 풀림)
    const result = await this.repo.delete({
      lastSeenAt: LessThan(cutoff),
      isBlocked: false,
    });
    await this.ips
      .delete({ lastSeenAt: LessThan(cutoff) })
      .catch(() => undefined);
    await this.days
      ?.delete({ day: LessThan(kstDay(cutoff.getTime())) })
      .catch(() => undefined);
    const n = result.affected ?? 0;
    if (n > 0) this.logger.log(`90일 지난 방문자 기록 ${n}건 삭제`);
    return n;
  }
}

function envAdminIds(): number[] {
  return (process.env.TELEGRAM_ADMIN_IDS ?? '')
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isFinite(v) && v > 0 && v !== 123456789);
}
