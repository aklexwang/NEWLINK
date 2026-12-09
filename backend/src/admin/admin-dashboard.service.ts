import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThanOrEqual, Repository } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { StatsRun } from '../stats/stats-run.entity';
import {
  emptySourceCounts,
  kstDayStart,
  kstRollingStart,
  privateJoinCountSelects,
  registerSourceSql,
  sqlBoolLiterals,
} from './admin-dashboard.logic';
import { summarizeMemberVisibility } from '../stats/member-page-count.logic';
import { loadMemberPageRows } from '../stats/member-page-rows';
import { asText } from '../common/as-text';
import { describeAdminMemberVisibility } from '../stats/public-list-visibility.logic';

type CountRow = Record<string, unknown>;

const DASHBOARD_CACHE_MS = 60_000;

@Injectable()
export class AdminDashboardService {
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepository: Repository<Channel>,
    @InjectRepository(StatsRun)
    private readonly runRepository: Repository<StatsRun>,
  ) {}

  /** 새로고침마다 전체 방을 다시 세지 않게 1분 동안 같은 결과를 쓴다 */
  private cache: { at: number; data: unknown } | null = null;

  async getDashboard() {
    if (this.cache && Date.now() - this.cache.at < DASHBOARD_CACHE_MS) {
      return this.cache.data as Awaited<
        ReturnType<AdminDashboardService['computeDashboard']>
      >;
    }
    const data = await this.computeDashboard();
    this.cache = { at: Date.now(), data };
    return data;
  }

  private async computeDashboard() {
    const driver = String(
      this.channelRepository.manager.connection.options.type,
    );
    const bool = sqlBoolLiterals(driver);
    const sourceExpr = registerSourceSql('channel', bool);
    const todayStart = kstDayStart();
    const weekStart = kstRollingStart(7);

    const [
      linkRows,
      memberRows,
      pendingCount,
      collectRows,
      languageRows,
      categoryRows,
      todayRows,
      weekRows,
      latest,
      privateRows,
      inviteQueueRows,
      todayKinds,
      weekKinds,
      adminRecent,
    ] = await Promise.all([
      this.channelRepository
        .createQueryBuilder('channel')
        .select('channel.linkType', 'linkType')
        .addSelect('COUNT(*)', 'cnt')
        // 실제 방만: 합쳐진 중복 링크 기록·거절된 제보는 세지 않는다 (미노출 숫자와 같은 기준)
        .where('channel.status <> :rejected', {
          rejected: ChannelStatus.REJECTED,
        })
        .andWhere(
          "(channel.collect_status IS NULL OR channel.collect_status <> 'merged')",
        )
        .groupBy('channel.linkType')
        .getRawMany<CountRow>(),
      // 회원 화면과 같은 판별 함수로 세기 위해 필요한 컬럼만 읽는다 (SQL 근사 아님)
      loadMemberPageRows(this.channelRepository, { onlyActive: false }),
      this.channelRepository.count({
        where: { status: ChannelStatus.PENDING },
      }),
      this.channelRepository
        .createQueryBuilder('channel')
        .select(`COALESCE(channel.collect_status, '(없음)')`, 'name')
        .addSelect('COUNT(*)', 'cnt')
        .groupBy(`COALESCE(channel.collect_status, '(없음)')`)
        .getRawMany<CountRow>(),
      this.channelRepository
        .createQueryBuilder('channel')
        .select(`COALESCE(channel.language, 'unknown')`, 'name')
        .addSelect('COUNT(*)', 'cnt')
        .groupBy(`COALESCE(channel.language, 'unknown')`)
        .getRawMany<CountRow>(),
      this.channelRepository
        .createQueryBuilder('channel')
        .select(
          `COALESCE(NULLIF(TRIM(channel.category), ''), '(없음)')`,
          'name',
        )
        .addSelect('COUNT(*)', 'cnt')
        .groupBy(`COALESCE(NULLIF(TRIM(channel.category), ''), '(없음)')`)
        .orderBy('cnt', 'DESC')
        .addOrderBy('name', 'ASC')
        .limit(10)
        .getRawMany<CountRow>(),
      this.channelRepository
        .createQueryBuilder('channel')
        .select(sourceExpr, 'source')
        .addSelect('COUNT(*)', 'cnt')
        .where('channel.createdAt >= :since', { since: todayStart })
        .groupBy(sourceExpr)
        .getRawMany<CountRow>(),
      this.channelRepository
        .createQueryBuilder('channel')
        .select(sourceExpr, 'source')
        .addSelect('COUNT(*)', 'cnt')
        .where('channel.createdAt >= :since', { since: weekStart })
        .groupBy(sourceExpr)
        .getRawMany<CountRow>(),
      this.runRepository.find({
        order: { startedAt: 'DESC' },
        take: 1,
      }),
      // 비공개(초대 링크) 방 수: 채널·그룹별
      this.channelRepository
        .createQueryBuilder('channel')
        .select('channel.linkType', 'linkType')
        .addSelect('COUNT(*)', 'cnt')
        .where('channel.status = :active', { active: ChannelStatus.ACTIVE })
        .andWhere(
          "(channel.link LIKE '%t.me/+%' OR channel.link LIKE '%/joinchat/%')",
        )
        .groupBy('channel.linkType')
        .getRawMany<CountRow>(),
      // 자동 발견이 모아 둔 초대 링크 중 아직 검사 전인 수
      this.channelRepository.manager
        .query(
          "SELECT COUNT(*) AS cnt FROM discovered_usernames WHERE source = 'invite' AND result = 'queued'",
        )
        .catch(() => [{ cnt: 0 }]) as Promise<CountRow[]>,
      // 등록 경로별: 공개 채널 / 비공개 채널 / 그룹
      this.channelRepository
        .createQueryBuilder('channel')
        .select(sourceExpr, 'source')
        .addSelect('channel.linkType', 'linkType')
        .addSelect(
          "CASE WHEN channel.link LIKE '%t.me/+%' OR channel.link LIKE '%/joinchat/%' THEN 1 ELSE 0 END",
          'priv',
        )
        .addSelect('COUNT(*)', 'cnt')
        .where('channel.createdAt >= :since', { since: todayStart })
        .groupBy(sourceExpr)
        .addGroupBy('channel.linkType')
        .addGroupBy(
          "CASE WHEN channel.link LIKE '%t.me/+%' OR channel.link LIKE '%/joinchat/%' THEN 1 ELSE 0 END",
        )
        .getRawMany<CountRow>(),
      this.channelRepository
        .createQueryBuilder('channel')
        .select(sourceExpr, 'source')
        .addSelect('channel.linkType', 'linkType')
        .addSelect(
          "CASE WHEN channel.link LIKE '%t.me/+%' OR channel.link LIKE '%/joinchat/%' THEN 1 ELSE 0 END",
          'priv',
        )
        .addSelect('COUNT(*)', 'cnt')
        .where('channel.createdAt >= :since', { since: weekStart })
        .groupBy(sourceExpr)
        .addGroupBy('channel.linkType')
        .addGroupBy(
          "CASE WHEN channel.link LIKE '%t.me/+%' OR channel.link LIKE '%/joinchat/%' THEN 1 ELSE 0 END",
        )
        .getRawMany<CountRow>(),
      // 링크 등록(어드민)으로 최근 7일 넣은 방: 회원 노출 여부까지 센다
      this.channelRepository.find({
        select: [
          'id',
          'createdAt',
          'status',
          'isVisible',
          'firstObservedAt',
          'collectStatus',
          'collectError',
          'language',
          'isPromoted',
          'autoRegistered',
          'submittedBy',
          'category',
          'title',
          'description',
          'illegalCleared',
        ],
        where: {
          createdAt: MoreThanOrEqual(weekStart),
          autoRegistered: false,
          submittedBy: IsNull(),
        },
      }),
    ]);

    let channelCount = 0;
    let groupCount = 0;
    for (const row of linkRows) {
      const n = toCount(row);
      if (String(row.linkType) === 'group') groupCount += n;
      else channelCount += n;
    }

    const member = summarizeMemberVisibility(memberRows);

    const collectStatus: Record<string, number> = {};
    for (const row of collectRows) {
      collectStatus[asText(row.name ?? '(없음)')] = toCount(row);
    }

    const language = { ko: 0, foreign: 0, unknown: 0 };
    for (const row of languageRows) {
      const key = asText(row.name ?? 'unknown');
      const n = toCount(row);
      if (key === 'ko') language.ko += n;
      else if (key === 'foreign') language.foreign += n;
      else language.unknown += n;
    }

    const categories = categoryRows.map((row) => ({
      name: asText(row.name ?? '(없음)'),
      count: toCount(row),
    }));

    // 비공개 입장요청 분류(입장됨/대기/미입장/확인 전)
    let privateJoinQb = this.channelRepository
      .createQueryBuilder('channel')
      .select('COUNT(*)', 'all')
      .where(
        "(channel.link LIKE '%t.me/+%' OR channel.link LIKE '%/joinchat/%')",
      )
      .andWhere(
        "(channel.collect_status IS NULL OR channel.collect_status NOT IN ('merged', 'invite_expired', 'gone', 'invalid'))",
      );
    for (const [expr, alias] of privateJoinCountSelects('channel', bool)) {
      privateJoinQb = privateJoinQb.addSelect(expr, alias);
    }
    const pj =
      (await privateJoinQb
        .getRawOne<Record<string, unknown>>()
        .catch(() => null)) ?? {};
    const pjNum = (k: string) => Number(pj[k] ?? 0) || 0;
    const privateJoin = {
      total: pjNum('total'),
      joined: pjNum('joined'),
      pending: pjNum('pending'),
      notJoined: pjNum('notJoined'),
      unchecked: pjNum('unchecked'),
    };

    const run = latest[0] ?? null;
    // 이번 수집에서 실제로 성공(수집 상태 정상)한 채널 수: 수집 시각이 이번 실행 시간 안이고 상태가 ok
    let succeeded: number | null = null;
    if (run) {
      succeeded = await this.channelRepository
        .createQueryBuilder('channel')
        .where('channel.lastCollectedAt >= :from', { from: run.startedAt })
        .andWhere('channel.lastCollectedAt <= :to', {
          to: run.finishedAt ?? new Date(),
        })
        .andWhere("channel.collectStatus = 'ok'")
        .getCount()
        .catch(() => null);
    }
    return {
      channelCount,
      groupCount,
      privateJoin,
      privateRooms: {
        channel: privateRows
          .filter((r) => String(r.linkType) !== 'group')
          .reduce((a, r) => a + toCount(r), 0),
        group: privateRows
          .filter((r) => String(r.linkType) === 'group')
          .reduce((a, r) => a + toCount(r), 0),
        queuedInvites: toCount(inviteQueueRows[0] ?? {}),
      },
      memberVisible: member.visible,
      memberHidden: member.hidden,
      memberAdminOnly: member.adminOnly,
      memberNotRooms: member.notRooms,
      memberAdultOnly: member.adultOnly,
      memberDuplicateExcess: member.duplicateExcess,
      memberListTotal: member.listTotal,
      hiddenReasons: member.hiddenReasons,
      registered: {
        today: fillSourceCounts(todayRows),
        last7d: fillSourceCounts(weekRows),
      },
      registeredKinds: {
        today: kindBreakdown(todayKinds),
        last7d: kindBreakdown(weekKinds),
      },
      adminRegistered: {
        today: countAdminVisibility(
          adminRecent.filter((row) => row.createdAt >= todayStart),
        ),
        last7d: countAdminVisibility(adminRecent),
      },
      pendingCount,
      collectStatus,
      language,
      categories,
      lastCollectRun: run
        ? {
            mode: run.mode,
            startedAt: run.startedAt,
            finishedAt: run.finishedAt,
            processed: run.processed,
            total: run.total,
            remaining: Math.max(0, (run.total ?? 0) - (run.processed ?? 0)),
            succeeded:
              succeeded == null
                ? null
                : Math.min(succeeded, run.processed ?? 0),
            failed:
              succeeded == null
                ? null
                : Math.max(
                    0,
                    (run.processed ?? 0) -
                      Math.min(succeeded, run.processed ?? 0),
                  ),
            status: run.finishedAt
              ? (run.endedReason ?? 'completed')
              : 'running',
          }
        : null,
    };
  }
}

/** 링크 등록으로 들어온 방 중 회원 화면에 보이는 수 / 숨김 수 */
function countAdminVisibility(rows: Channel[]): {
  total: number;
  visible: number;
  hidden: number;
} {
  let visible = 0;
  for (const row of rows) {
    if (describeAdminMemberVisibility(row).visible) visible += 1;
  }
  return { total: rows.length, visible, hidden: rows.length - visible };
}

type Kinds = { channelPublic: number; channelPrivate: number; group: number };

/** 등록 경로(auto/admin/report)마다 공개 채널·비공개 채널·그룹 수 */
function kindBreakdown(
  rows: CountRow[],
): Record<'auto' | 'admin' | 'report', Kinds> {
  const empty = (): Kinds => ({
    channelPublic: 0,
    channelPrivate: 0,
    group: 0,
  });
  const out = { auto: empty(), admin: empty(), report: empty() };
  for (const row of rows) {
    const source = asText(row.source ?? '') as keyof typeof out;
    if (!(source in out)) continue;
    const n = toCount(row);
    if (String(row.linkType) === 'group') out[source].group += n;
    else if (Number(row.priv) === 1) out[source].channelPrivate += n;
    else out[source].channelPublic += n;
  }
  return out;
}

function toCount(row: CountRow): number {
  return Number(row.cnt ?? 0) || 0;
}

function fillSourceCounts(rows: CountRow[]) {
  const out = emptySourceCounts();
  for (const row of rows) {
    const n = toCount(row);
    const source = asText(row.source ?? '');
    if (source === 'auto' || source === 'admin' || source === 'report') {
      out[source] += n;
    }
    out.total += n;
  }
  return out;
}
