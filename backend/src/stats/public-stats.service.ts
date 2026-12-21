import { collectErrorText } from './telegram-preview-html';
import { TelegramAvatarService } from '../channels/telegram-avatar.service';
import { Cron } from '@nestjs/schedule';
import {
  ADULT_CATEGORY,
  isAdminOnlyCategory,
} from '../channels/auto-expose.logic';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, MoreThanOrEqual, Repository } from 'typeorm';
import { lastBumpAt } from './feed-bump.logic';
import { Channel, ChannelStatus, LinkType } from '../channels/channel.entity';
import { isVisibleOnPublicLists } from '../channels/channel-language.logic';
import { shouldHideIllegalSuspicion } from '../channels/illegal-content.logic';
import {
  allowAdultInList,
  isPendingCategory,
} from '../channels/auto-expose.logic';
import { dedupeChannelsByLink } from '../channels/channel-link.logic';
import { isPublicCollectable } from './collect-visibility';
import { feedSince } from '../users/feed-prefs.logic';
import {
  isMemberVisible,
  pickBestMemberRow,
  selectMemberVisibleRows,
} from './member-visible.logic';
import { telegramChatIdVariants } from './linked-chat.logic';
import { sliceRankingPage } from './collect-budget.logic';
import { lastPostAtFromCollectedPosts } from './stats-collect.logic';
import {
  collapseWeeklyRankUps,
  isWeeklyHeadlineChannel,
} from './weekly-headlines.logic';
import { ChannelsService } from '../channels/channels.service';
import { extractTelegramUsernameFromLink } from '../channels/telegram-username';
import {
  buildChannelBadges,
  RISING_MIN_MEMBERS,
  type ChannelBadge,
  isMemberSurgeSuspected,
} from './channel-badges';
import { ChannelEvent, ChannelEventType } from './channel-event.entity';
import {
  addKstDays,
  DATA_SHORT_DAYS,
  formatKstYmd,
} from './channel-metrics.math';
import { GroupMessage } from './group-message.entity';
import { ChannelPost } from './channel-post.entity';
import { dedupeByTitle, normalizeTitleKey } from './title-dedupe.logic';
import { FeedFilterService } from './feed-filter.service';
import { hasBlockWord, isAdPost } from './feed-filter.logic';
import { ChannelScore } from './channel-score.entity';
import { ChannelSnapshot } from './channel-snapshot.entity';
import type {
  HomeFeedQueryDto,
  RankingQueryDto,
  RankingSort,
  StatsRange,
} from './dto/public-stats.dto';
import { parseCompareIds } from './dto/public-stats.dto';
import {
  formatIsoWeek,
  currentIsoWeek,
  isoWeekRangeKst,
  isAfterIsoWeek,
  parseIsoWeek,
  previousIsoWeek,
} from './kst-week';
import { asText } from '../common/as-text';
import { isBannerLive } from '../ads/ad-banner.logic';
import { RankAd } from '../ads/rank-ad.entity';
import { composeAdSlots } from '../ads/rank-ad.logic';

const HOME_CACHE_MS = 3 * 60 * 1000;
/** 홈 피드에서 보는 최근 글 기간 */
const FEED_LOOKBACK_DAYS = 7;
type LatestFeedPost = {
  messageId: number;
  text: string | null;
  mediaType: string;
  views: number | null;
  postedAt: string;
};
/** 예전에 저장된 채널 알림 글(종류 표시 전) 거르기 */
const SERVICE_TEXT_RE =
  /^(channel (photo|name|title) (updated|changed|removed)|channel created|.{0,80} pinned( a| «| ")|.{0,80}(pinned|고정했습니다)|live stream (started|finished|scheduled)|video chat (started|ended))/i;
/** 순위 목록용 공개 채널 묶음. 요청마다 전체 표를 읽지 않게 잠깐 들고 있는다 */
const RANKING_POOL_MS = 60 * 1000;
/**
 * 순위 묶음이 읽는 칸. 노출 판정(수집·언어·불법 의심)·중복 대표 고르기·정렬·배지·목록 출력에 필요한 것만.
 * 70여 칸 전체를 1.5만 행 읽으면 메모리가 수백 MB 로 늘어난다.
 */
const RANKING_POOL_COLUMNS: (keyof Channel)[] = [
  'id',
  'impersonation',
  'title',
  'link',
  'linkType',
  'category',
  'description',
  'recommendCount',
  'status',
  'isPromoted',
  'submittedBy',
  'autoRegistered',
  'avatarUrl',
  'avatarApproved',
  'memberCount',
  'username',
  'firstObservedAt',
  'collectStatus',
  'language',
  'isVisible',
  'score',
  'grade',
  'viewRate',
  'growth24h',
  'growth7d',
  'growth30d',
  'memberDelta7d',
  'medianViews7d',
  'posts7d',
  'observedDays',
  'isVerified',
  'illegalCleared',
  'createdOn',
  'createdAt',
  'updatedAt',
];

const WEEKLY_EVENT_TYPES: ChannelEventType[] = [
  'title_changed',
  'username_changed',
  'first_seen',
  'rank_up',
];

export type ChannelSummary = {
  id: string;
  rank: number | null;
  rankTotal: number;
  score: number | null;
  grade: string | null;
  medianViews7d: number | null;
  viewRate: number | null;
  memberDelta7d: number | null;
  growth7d: number | null;
  posts7d: number | null;
  postsApprox: number | null;
  collectedPosts: number;
  photos: number;
  videos: number;
  mentions: number;
  observedDays: number | null;
  sparkline14: (number | null)[];
};

export type GroupConversationItem = {
  messageId: number;
  postedAt: string;
  /** 개인정보를 가린 본문(사진만 있는 글이면 null) */
  text: string | null;
  mediaType: string;
  isAdminPost: boolean;
  isPinned: boolean;
};

/** 쉼표로 받은 카테고리 → Set (없으면 null = 전체) */
function parseFeedCategories(raw?: string): Set<string> | null {
  const list = (raw ?? '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 60);
  return list.length ? new Set(list) : null;
}

/** 캐시 키에 붙일 필터 표시 (필터 없으면 빈 글자 → 기존 캐시 그대로) */
function feedFilterKey(query: { categories?: string; days?: number }): string {
  const cats = parseFeedCategories(query.categories);
  const days = Number(query.days) || 0;
  if (!cats && !days) return '';
  return `:f=${cats ? [...cats].sort().join('|') : ''}:d=${days}`;
}

@Injectable()
export class PublicStatsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PublicStatsService.name);
  private homeCache: { expiresAt: number; data: unknown } | null = null;
  private rankingPool: {
    expiresAt: number;
    rows: Channel[];
    illegalIds: Set<string>;
  } | null = null;
  private rankingPoolLoading: Promise<{
    rows: Channel[];
    illegalIds: Set<string>;
  }> | null = null;
  private readonly feedCache = new Map<
    string,
    { expiresAt: number; data: unknown }
  >();

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepository: Repository<Channel>,
    @InjectRepository(ChannelScore)
    private readonly scoreRepository: Repository<ChannelScore>,
    @InjectRepository(ChannelSnapshot)
    private readonly snapshotRepository: Repository<ChannelSnapshot>,
    @InjectRepository(ChannelPost)
    private readonly postRepository: Repository<ChannelPost>,
    @InjectRepository(ChannelEvent)
    private readonly eventRepository: Repository<ChannelEvent>,
    private readonly channelsService: ChannelsService,
    @InjectRepository(RankAd)
    private readonly rankAdRepository: Repository<RankAd>,
    @Optional() private readonly feedFilter?: FeedFilterService,
    @Optional()
    @InjectRepository(GroupMessage)
    private readonly groupMessageRepository?: Repository<GroupMessage>,
    @Optional() private readonly avatars?: TelegramAvatarService,
  ) {}

  async getDetailByUsername(usernameRaw: string) {
    const username = usernameRaw.replace(/^@/, '').trim().toLowerCase();
    if (!username) {
      throw new BadRequestException('username이 필요합니다.');
    }
    const rows = await this.channelRepository
      .createQueryBuilder('channel')
      .where('channel.status = :status', { status: ChannelStatus.ACTIVE })
      .andWhere('LOWER(channel.username) = :username', { username })
      .getMany();
    // 같은 username 행이 여럿이면 노출 가능한 행을 먼저, 그다음 가장 좋은 행
    const channel = pickBestMemberRow(
      rows.filter((r) => !isAdminOnlyCategory(r.category)),
    );
    if (!channel) {
      throw new NotFoundException('채널을 찾을 수 없습니다.');
    }
    return this.buildDetail(channel);
  }

  async getDetailById(id: string) {
    const channel = await this.requireActive(id);
    return this.buildDetail(channel);
  }

  async getStatsSeries(id: string, range: StatsRange = '7') {
    const channel = await this.requireActive(id);
    const days = Number(range);
    const today = formatKstYmd();
    const start = addKstDays(today, -(days - 1));
    const snaps = await this.snapshotRepository.find({
      where: { channelId: channel.id },
    });
    const byDay = new Map(snaps.map((s) => [s.capturedOn, s]));
    const points: {
      date: string;
      memberCount: number | null;
      medianViews7d: number | null;
    }[] = [];
    for (let i = 0; i < days; i += 1) {
      const date = addKstDays(start, i);
      const snap = byDay.get(date);
      points.push({
        date,
        memberCount: snap ? snap.memberCount : null,
        medianViews7d: snap ? snap.medianViews7d : null,
      });
    }
    return { channelId: channel.id, range: days, points };
  }

  async getPosts(id: string, limit = 20) {
    const channel = await this.requireActive(id);
    if (channel.linkType === LinkType.GROUP) return [];
    const posts = await this.postRepository.find({
      where: { channelId: channel.id },
      order: { postedAt: 'DESC' },
      take: limit,
    });
    const username =
      channel.username ?? extractTelegramUsernameFromLink(channel.link);
    return posts.map((post) => ({
      messageId: post.messageId,
      postedAt: post.postedAt.toISOString(),
      views: post.views,
      mediaType: post.mediaType,
      /** 수집 때 저장해 둔 글 앞부분(최대 200자). 채널 글만 (그룹은 위에서 빈 목록) */
      text: post.textExcerpt ?? null,
      username: username ?? null,
      link: username
        ? `https://t.me/${username}/${post.messageId}`
        : channel.link,
    }));
  }

  /**
   * 그룹 대화(개인정보 가린 본문, 보낸 사람 없음) + 활동 숫자.
   * 채널이면 빈 값. 수집 계정이 회원이 아닌 비공개 그룹도 빈 값(collected=false).
   */
  async getGroupConversation(id: string, limit = 30) {
    const channel = await this.requireActive(id);
    const empty = {
      channelId: channel.id,
      collected: false,
      activity24h: null as number | null,
      activity7d: null as number | null,
      activeSenders7d: null as number | null,
      lastMessageAt: null as string | null,
      pinned: null as GroupConversationItem | null,
      adminPosts: [] as GroupConversationItem[],
      messages: [] as GroupConversationItem[],
    };
    if (channel.linkType !== LinkType.GROUP || !this.groupMessageRepository) {
      return empty;
    }
    const rows = await this.groupMessageRepository.find({
      where: { channelId: channel.id },
      order: { messageId: 'DESC' },
      take: 80,
    });
    const snap = await this.snapshotRepository.findOne({
      where: { channelId: channel.id },
      order: { capturedOn: 'DESC' },
    });
    const toItem = (r: GroupMessage): GroupConversationItem => ({
      messageId: r.messageId,
      postedAt: r.postedAt.toISOString(),
      text: r.text,
      mediaType: r.mediaType,
      isAdminPost: r.isAdminPost,
      isPinned: r.isPinned,
    });
    const pinned = rows.find((r) => r.isPinned) ?? null;
    return {
      ...empty,
      collected: rows.length > 0,
      activity24h: snap?.activity24h ?? null,
      activity7d: snap?.activity7d ?? channel.posts7d ?? null,
      activeSenders7d: channel.groupActiveSenders ?? null,
      lastMessageAt: rows.length > 0 ? rows[0].postedAt.toISOString() : null,
      pinned: pinned ? toItem(pinned) : null,
      adminPosts: rows
        .filter((r) => r.isAdminPost && !r.isPinned)
        .slice(0, 5)
        .map(toItem),
      messages: rows
        .filter((r) => !r.isPinned)
        .slice(0, Math.max(1, Math.min(limit, 50)))
        .map(toItem),
    };
  }

  async getEvents(id: string, limit = 20) {
    const channel = await this.requireActive(id);
    const events = await this.eventRepository.find({
      where: { channelId: channel.id },
      order: { occurredAt: 'DESC' },
      take: limit,
    });
    return events.map((event) => ({
      id: event.id,
      type: event.type,
      before: event.before,
      after: event.after,
      occurredAt: event.occurredAt.toISOString(),
    }));
  }

  async getMediaMix(id: string) {
    const channel = await this.requireActive(id);
    if (channel.linkType === LinkType.GROUP) {
      return {
        channelId: channel.id,
        rangeDays: 90,
        total: 0,
        byType: { text: 0, photo: 0, video: 0, file: 0, other: 0 },
        topSources: [] as { source: string; count: number }[],
      };
    }
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const posts = await this.postRepository.find({
      where: { channelId: channel.id, postedAt: MoreThanOrEqual(since) },
    });
    const byType: Record<string, number> = {
      text: 0,
      photo: 0,
      video: 0,
      file: 0,
      other: 0,
    };
    const sourceCounts = new Map<string, number>();
    for (const post of posts) {
      byType[post.mediaType] = (byType[post.mediaType] ?? 0) + 1;
      if (post.forwardedFrom) {
        sourceCounts.set(
          post.forwardedFrom,
          (sourceCounts.get(post.forwardedFrom) ?? 0) + 1,
        );
      }
    }
    const topSources = [...sourceCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([source, count]) => ({ source, count }));
    return {
      channelId: channel.id,
      rangeDays: 90,
      total: posts.length,
      byType,
      topSources,
    };
  }

  async getWeekly(weekRaw?: string) {
    const today = formatKstYmd();
    let year: number;
    let week: number;
    if (weekRaw) {
      const parsed = parseIsoWeek(weekRaw);
      if (!parsed) {
        throw new BadRequestException('week는 YYYY-Www 형식이어야 합니다.');
      }
      year = parsed.year;
      week = parsed.week;
      if (isAfterIsoWeek(year, week, today)) {
        const current = currentIsoWeek(today);
        year = current.year;
        week = current.week;
      }
    } else {
      const prev = previousIsoWeek(today);
      year = prev.year;
      week = prev.week;
    }
    const { startYmd, endYmd } = isoWeekRangeKst(year, week);
    const start = new Date(`${startYmd}T00:00:00+09:00`);
    const weekEnd = new Date(`${endYmd}T23:59:59.999+09:00`);
    const now = new Date();
    const end = weekEnd.getTime() > now.getTime() ? now : weekEnd;
    const events = await this.eventRepository.find({
      where: {
        type: In(WEEKLY_EVENT_TYPES),
        occurredAt: Between(start, end),
      },
      order: { occurredAt: 'DESC' },
    });
    const channelIds = [...new Set(events.map((e) => e.channelId))];
    const channels =
      channelIds.length === 0
        ? []
        : await this.channelRepository.find({ where: { id: In(channelIds) } });
    const channelMap = new Map(channels.map((c) => [c.id, c]));
    const visibleEvents = events.filter((event) => {
      const ch = channelMap.get(event.channelId);
      return ch != null && isWeeklyHeadlineChannel(ch);
    });

    const mapEvent = (event: ChannelEvent) => {
      const ch = channelMap.get(event.channelId);
      return {
        id: event.id,
        channelId: event.channelId,
        channelTitle: ch?.title ?? null,
        username: ch?.username ?? null,
        type: event.type,
        before: event.before,
        after: event.after,
        occurredAt: event.occurredAt.toISOString(),
      };
    };

    const titleChanged = visibleEvents
      .filter((e) => e.type === 'title_changed')
      .map(mapEvent);
    const usernameChanged = visibleEvents
      .filter((e) => e.type === 'username_changed')
      .map(mapEvent);
    const firstSeen = visibleEvents
      .filter((e) => e.type === 'first_seen')
      .map(mapEvent);
    const rankUp = collapseWeeklyRankUps(
      visibleEvents.filter((e) => e.type === 'rank_up'),
    ).map(mapEvent);

    return {
      week: formatIsoWeek(year, week),
      start: startYmd,
      end: endYmd,
      counts: {
        titleChanged: titleChanged.length,
        usernameChanged: usernameChanged.length,
        firstSeen: firstSeen.length,
        rankUp: rankUp.length,
      },
      titleChanged,
      usernameChanged,
      firstSeen,
      rankUp,
    };
  }

  /** 홈 피드만 "오래됨" 표시 (홈 전체 다시 계산 없이 가볍게) */
  clearFeedCache() {
    for (const entry of this.feedCache.values()) entry.expiresAt = 0;
  }

  clearPublicCaches() {
    this.rankAdCache.clear();
    this.summaryCache.clear();
    // 지우지 않고 "오래됨" 표시만: 다음 요청은 이전 결과를 바로 받고, 뒤에서 새로 계산한다
    if (this.homeCache) this.homeCache.expiresAt = 0;
    for (const entry of this.feedCache.values()) entry.expiresAt = 0;
    // 수집이 끝난 직후 등: 첫 화면은 바로 새로 계산해 둔다
    this.warmHomeCaches();
    this.rankingPool = null;
  }

  /**
   * 활성 채널 전체를 60초 동안 한 번만 읽는다. 동시에 여러 요청이 와도 읽기는 한 번.
   * 채널 1.5만 개에서 순위·카테고리 화면을 넘길 때마다 표 전체를 읽으면 무료 서버(512MB)가 버티지 못한다.
   * 돌려준 배열·행은 바꾸지 말 것 (필터·정렬은 새 배열로).
   */
  private async loadRankingPool(): Promise<{
    rows: Channel[];
    illegalIds: Set<string>;
  }> {
    const now = Date.now();
    if (this.rankingPool && this.rankingPool.expiresAt > now) {
      return this.rankingPool;
    }
    if (this.rankingPoolLoading) return this.rankingPoolLoading;
    this.rankingPoolLoading = this.channelRepository
      .find({
        where: { status: ChannelStatus.ACTIVE },
        select: RANKING_POOL_COLUMNS,
      })
      .then((rows) => {
        // 불법 의심 판정에만 쓰는 소개글은 판정 뒤 버려 메모리를 줄인다 (이 행들은 이 묶음 전용)
        const illegalIds = new Set<string>();
        for (const row of rows) {
          if (shouldHideIllegalSuspicion(row)) illegalIds.add(row.id);
          row.description = '';
        }
        const pool = {
          expiresAt: Date.now() + RANKING_POOL_MS,
          rows,
          illegalIds,
        };
        this.rankingPool = pool;
        return pool;
      })
      .finally(() => {
        this.rankingPoolLoading = null;
      });
    return this.rankingPoolLoading;
  }

  async getHome() {
    if (this.homeCache) {
      // 만료됐어도 이전 결과를 바로 주고, 새 계산은 뒤에서 한 번만 (첫 방문자가 3~4초 기다리지 않게)
      if (this.homeCache.expiresAt <= Date.now())
        this.refreshInBackground('home', () => this.computeHome());
      return this.homeCache.data;
    }
    return this.computeHome();
  }

  /** 같은 계산이 이미 돌고 있으면 또 시작하지 않는다 */
  private readonly refreshing = new Set<string>();
  private refreshInBackground(key: string, run: () => Promise<unknown>) {
    if (this.refreshing.has(key)) return;
    this.refreshing.add(key);
    void run()
      .catch((error: unknown) =>
        this.logger.warn(
          `캐시 새로고침 실패(${key}): ${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      .finally(() => this.refreshing.delete(key));
  }

  onApplicationBootstrap() {
    // 서버가 막 켜졌을 때 첫 방문자가 기다리지 않게 (DB 연결이 자리 잡은 뒤)
    setTimeout(() => this.warmHomeCaches(), 10_000).unref?.();
  }

  /** 3분마다 첫 화면·피드 첫 장을 미리 새로 만든다 → 방문자가 없던 뒤에도 늘 최신 */
  @Cron('*/3 * * * *')
  rewarmHomeCaches() {
    this.warmHomeCaches();
    void this.warmFeedAvatars().catch(() => undefined);
  }

  /** 피드 첫 장 방들의 프로필 사진을 서버에 미리 받아 둔다 (처음 여는 사람의 사진 로딩이 느리지 않게) */
  private async warmFeedAvatars() {
    if (!this.avatars) return;
    const cached = this.feedCache.get('feed:channel::20') as
      | { data?: { items?: { link?: string | null }[] } }
      | undefined;
    const links = (cached?.data?.items ?? [])
      .map((i) => i.link)
      .filter((l): l is string => Boolean(l));
    for (const link of links) {
      await this.avatars.fetchAvatarImage({ link }).catch(() => null);
    }
  }

  /** 첫 화면 데이터를 미리 계산해 둔다 */
  warmHomeCaches() {
    this.refreshInBackground('home', () => this.computeHome());
    this.refreshInBackground('feed:channel::20', () =>
      this.computeFeed({ type: 'channel', limit: 20 }),
    );
  }

  private async computeHome() {
    const weekly = await this.getWeekly(currentIsoWeek(formatKstYmd()).label);
    let topBy: 'score' | 'members' = 'score';
    let top = await this.listRanking({ sort: 'score', limit: 10 });
    const scoredCount = top.filter((item) => item.score != null).length;
    if (scoredCount < 3) {
      topBy = 'members';
      top = await this.listRanking({ sort: 'members', limit: 10 });
    }

    const rising = await this.listRanking({ sort: 'rising', limit: 1 });
    const promoted = (await this.channelsService.findActivePromoted(8)).filter(
      (ch) => isPublicCollectable(ch),
    );

    const data = {
      week: weekly.week,
      topBy,
      topChannels: top.map((item) => this.toHomeCard(item)),
      headlines: {
        risingTitle: rising[0]?.title ?? null,
        risingId: rising[0]?.id ?? null,
        risingUsername: this.stripAt(rising[0]?.username),
        risingLink: rising[0]?.link ?? null,
        firstSeenCount: weekly.counts.firstSeen,
        rankUpCount: weekly.counts.rankUp,
        firstSeen: weekly.firstSeen.slice(0, 8).map((item) => ({
          id: item.channelId,
          title: item.channelTitle,
          username: item.username,
        })),
        rankUp: weekly.rankUp.slice(0, 8).map((item) => ({
          id: item.channelId,
          title: item.channelTitle,
          username: item.username,
        })),
      },
      promoted: promoted.map((ch) => ({
        id: ch.id,
        title: ch.title,
        username: ch.username ?? extractTelegramUsernameFromLink(ch.link),
        link: ch.link,
        avatarUrl: this.channelsService.getListAvatarUrl(ch),
        category: ch.category,
        linkType: ch.linkType,
      })),
    };

    this.homeCache = { expiresAt: Date.now() + HOME_CACHE_MS, data };
    return data;
  }

  async getFeed(query: HomeFeedQueryDto) {
    const type = query.type ?? 'channel';
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
    const cacheKey = `feed:${type}:${query.cursor ?? ''}:${limit}${feedFilterKey(query)}`;
    const cached = this.feedCache.get(cacheKey);
    if (cached) {
      // 조금 지난 캐시는 일단 주고 뒤에서 새로 만든다. 한참(5분 넘게) 지난 캐시는 주지 않는다
      // (아무도 안 보던 시간 뒤 첫 방문자에게 1시간 전 피드가 보이던 문제)
      if (cached.expiresAt > Date.now()) return cached.data;
      if (Date.now() - cached.expiresAt < 5 * 60_000) {
        this.refreshInBackground(cacheKey, () => this.computeFeed(query));
        return cached.data;
      }
    }
    return this.computeFeed(query);
  }

  private async computeFeed(query: HomeFeedQueryDto) {
    const type = query.type ?? 'channel';
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
    const cacheKey = `feed:${type}:${query.cursor ?? ''}:${limit}${feedFilterKey(query)}`;
    // 회원 피드 필터 (고른 카테고리만 · 최근 n일 글만)
    const filterCats = parseFeedCategories(query.categories);
    const filterSince = feedSince(Number(query.days) || 0);

    // 관리자가 홈 피드 방을 골라 두었으면 고른 방이 먼저(방마다 최신 글 1개, 새 글 순),
    // 고른 방을 다 보면 그 아래로 자동 피드(전체 방 최신 글 순)가 이어진다.
    // 고른 방이 있으면 첫 화면은 그 방들만 DB 에서 읽는다 (방 7천 개를 다 읽으면 첫 열기가 느림)
    const pickedRows = await this.channelRepository.find({
      where: { status: ChannelStatus.ACTIVE, feedPicked: true },
    });
    // 관리자가 직접 고른 방은 성인도 나온다
    const picked = selectMemberVisibleRows(pickedRows, ADULT_CATEGORY).filter(
      (c) => c.feedPicked && c.linkType === LinkType.CHANNEL,
    );
    const pickMode = picked.length > 0;
    const autoPhase =
      pickMode && (query.cursor ?? '').startsWith(FEED_AUTO_CURSOR);
    const innerCursor = autoPhase
      ? query.cursor!.slice(FEED_AUTO_CURSOR.length)
      : query.cursor;
    const memberFilter = (row: FeedRow) =>
      (!filterCats || filterCats.has(row.channel.category)) &&
      (!filterSince || (row.lastPostAt as Date) >= filterSince);

    const slice: FeedRow[] = [];
    let nextCursor: string | null = null;

    if (pickMode && !autoPhase) {
      const rows = (await this.feedRowsFor(picked, true)).filter(memberFilter);
      // 고른 방은 광고 거르기 없이, 숨길 키워드만 적용
      const r = await this.scanFeedRows(
        rows,
        innerCursor,
        limit,
        (await this.feedFilter?.get()) ?? null,
        true,
        filterSince,
      );
      slice.push(...r.items);
      nextCursor = r.nextCursor;
    }

    if (!pickMode || autoPhase || (slice.length < limit && !nextCursor)) {
      // 자동 피드: 회원에게 보이는 방 전체(고른 방과 같은 방·같은 이름은 빼고)
      const pickedIds = new Set(picked.map((c) => c.id));
      const pickedTitles = new Set(
        picked.map((c) => normalizeTitleKey(c.title)).filter(Boolean),
      );
      let channels = selectMemberVisibleRows(
        await this.channelRepository.find({
          where: { status: ChannelStatus.ACTIVE },
        }),
      ).filter(
        (c) =>
          !pickedIds.has(c.id) && !pickedTitles.has(normalizeTitleKey(c.title)),
      );
      // 고른 방 아래 이어지는 자동 피드는 글이 있는 채널만
      const autoType = pickMode ? 'channel' : type;
      if (autoType === 'channel')
        channels = channels.filter((c) => c.linkType === LinkType.CHANNEL);
      else if (autoType === 'group')
        channels = channels.filter((c) => c.linkType === LinkType.GROUP);
      const rows = (await this.feedRowsFor(channels, false)).filter(
        memberFilter,
      );
      // 광고 거르기: 제외 카테고리는 빼고, 최근 글에 광고 단어가 여러 개면 뺀다
      const filter = (await this.feedFilter?.get()) ?? null;
      const r = await this.scanFeedRows(
        rows,
        pickMode && !autoPhase ? undefined : innerCursor,
        limit - slice.length,
        filter,
        false,
        filterSince,
      );
      slice.push(...r.items);
      nextCursor = r.nextCursor
        ? pickMode
          ? `${FEED_AUTO_CURSOR}${r.nextCursor}`
          : r.nextCursor
        : null;
    }

    const data = {
      items: slice.map(
        ({ channel, lastPostAt, activityKind, bumped, post }) => ({
          id: channel.id,
          // 피드 줄 고유 키 (같은 방 글이 여러 줄로 나올 수 있어서, 12/16)
          key: post ? `${channel.id}:${post.messageId}` : channel.id,
          title: channel.title,
          username:
            channel.username ?? extractTelegramUsernameFromLink(channel.link),
          link: channel.link,
          avatarUrl: this.channelsService.getListAvatarUrl(channel),
          category: channel.category,
          linkType: channel.linkType,
          memberCount: channel.memberCount,
          growth7d: channel.growth7d,
          memberDelta7d: channel.memberDelta7d ?? null,
          impersonation: Boolean(channel.impersonation),
          grade: channel.grade,
          score: channel.score,
          // 방 개설일 (피드에 조회수 대신, 12/14)
          createdOn: channel.createdOn
            ? new Date(channel.createdOn).toISOString()
            : null,
          lastPostAt: (lastPostAt as Date).toISOString(),
          activityKind,
          // 다시 올린 글이면 시간은 lastPostAt(방금)으로 보여 준다
          bumped: Boolean(bumped),
          // 채널의 최근 글 하나 (앞부분 200자만 저장돼 있음, 그룹은 글을 저장하지 않음)
          latestPost: post ?? null,
        }),
      ),
      nextCursor,
    };
    this.feedCache.set(cacheKey, {
      expiresAt: Date.now() + HOME_CACHE_MS,
      data,
    });
    return data;
  }

  /** 방들의 피드 줄(최근 글 시각 순, 같은 이름은 최근 것 하나) */
  private async feedRowsFor(
    channels: Channel[],
    pickMode: boolean,
  ): Promise<FeedRow[]> {
    if (channels.length === 0) return [];
    const lastQuery = this.postRepository
      .createQueryBuilder('post')
      .select('post.channel_id', 'channelId')
      .addSelect('MAX(post.posted_at)', 'lastPostAt')
      // 순서는 피드에 보이는 글 기준: 지워진 글·알림(service) 글은 빼고 최신 글 시각
      .andWhere('post.deleted_at IS NULL')
      .andWhere("post.media_type <> 'service'");
    if (pickMode) {
      // 고른 방은 글이 오래됐어도 최신 글로 나온다
      lastQuery.andWhere('post.channel_id IN (:...ids)', {
        ids: channels.map((c) => c.id),
      });
    } else {
      // 자동 피드는 최근 활동만 보면 되므로 최근 며칠 글만 훑는다 (게시글이 쌓여도 느려지지 않게)
      lastQuery.andWhere('post.posted_at >= :since', {
        since: new Date(Date.now() - FEED_LOOKBACK_DAYS * 86_400_000),
      });
    }
    const lastPosts = await lastQuery
      .groupBy('post.channel_id')
      .getRawMany<Record<string, unknown>>();
    const lastMap = new Map<string, Date>();
    for (const row of lastPosts) {
      const id = asText(row.channelId ?? row.channel_id);
      const rawAt = row.lastPostAt ?? row.last_post_at;
      const last = lastPostAtFromCollectedPosts([
        { postedAt: rawAt instanceof Date ? rawAt : asText(rawAt) },
      ]);
      if (id && last) lastMap.set(id, last);
    }
    const rows: FeedRow[] = channels
      .map((channel): FeedRow => {
        if (channel.linkType === LinkType.GROUP) {
          const ok = channel.collectStatus === 'ok' && channel.lastCollectedAt;
          return {
            channel,
            lastPostAt: ok ? channel.lastCollectedAt : null,
            activityKind: 'members',
          };
        }
        const real = lastMap.get(channel.id) ?? null;
        // 고른 방 다시 올리기: 정한 분마다 최신 글을 맨 위로 (시간은 "방금")
        if (pickMode && real && channel.feedBumpMinutes) {
          const bump = lastBumpAt(channel.id, channel.feedBumpMinutes);
          if (bump.getTime() > real.getTime())
            return {
              channel,
              lastPostAt: bump,
              activityKind: 'post',
              bumped: true,
            };
        }
        return {
          channel,
          lastPostAt: real,
          activityKind: 'post',
        };
      })
      .filter((row) => row.lastPostAt != null)
      .sort((a, b) => {
        const dt =
          (b.lastPostAt as Date).getTime() - (a.lastPostAt as Date).getTime();
        if (dt !== 0) return dt;
        return b.channel.id.localeCompare(a.channel.id);
      });
    // 이름이 같은 방은 최근 활동이 더 최근인 하나만
    const seenTitles = new Set<string>();
    return rows.filter((row) => {
      const key = normalizeTitleKey(row.channel.title);
      if (!key) return true;
      if (seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    });
  }

  /**
   * 커서 다음부터 limit 개. filter 가 있으면 제외 카테고리·광고 글은 건너뛴다.
   * 12/16: 방 하나당 한 줄 → "글 하나당 한 줄"(방마다 최근 글 FEED_POSTS_PER_ROOM 개까지).
   *  새 글이 올라와도 예전 글이 피드에서 사라지지 않는다.
   *  방들은 최근 글 시각 순이고, 방의 다른 글은 그보다 늦을 수 없으므로
   *  "아직 안 읽은 방의 최근 글 시각"보다 새 글만 순서대로 내보낸다.
   */
  private async scanFeedRows(
    rows: FeedRow[],
    rawCursor: string | undefined,
    limit: number,
    filter: Awaited<ReturnType<FeedFilterService['get']>> | null,
    blockOnly = false,
    since: Date | null = null,
  ): Promise<{ items: FeedRow[]; nextCursor: string | null }> {
    const items: FeedRow[] = [];
    if (limit <= 0) return { items, nextCursor: null };
    const cursor = parseFeedCursor(rawCursor);
    const excluded = new Set(
      blockOnly ? [] : (filter?.excludeCategories ?? []),
    );
    const blockWords = filter?.blockWords ?? [];
    const pool: FeedRow[] = [];
    const after = (x: FeedRow) => {
      if (!cursor) return true;
      const at = (x.lastPostAt as Date).getTime();
      if (at !== cursor.at) return at < cursor.at;
      return feedItemKey(x) < cursor.id;
    };
    const emit = (bound: number | null) => {
      pool.sort(compareFeedRows);
      while (pool.length && items.length < limit) {
        const top = pool[0];
        if (bound != null && (top.lastPostAt as Date).getTime() < bound) break;
        pool.shift();
        items.push(top);
      }
    };
    let i = 0;
    while (items.length < limit && i < rows.length) {
      const chunk = rows.slice(i, i + Math.max(limit * 2, 30));
      i += chunk.length;
      const recent = await this.recentPostsFor(
        chunk
          .filter((r) => r.channel.linkType === LinkType.CHANNEL)
          .map((r) => r.channel.id),
        FEED_POSTS_PER_ROOM * 4,
      );
      for (const row of chunk) {
        if (excluded.has(row.channel.category)) continue;
        if (row.channel.linkType !== LinkType.CHANNEL) {
          // 그룹은 글을 저장하지 않으니 방 하나당 한 줄 그대로
          if (
            hasBlockWord([row.channel.title, row.channel.username], blockWords)
          )
            continue;
          if (after(row)) pool.push(row);
          continue;
        }
        const list = spacedFeedPosts(recent.get(row.channel.id) ?? []);
        if (list.length === 0) {
          // 최근 30일 글을 못 읽은 방(고른 방): 예전처럼 한 줄
          if (
            !hasBlockWord(
              [row.channel.title, row.channel.username],
              blockWords,
            ) &&
            after(row)
          )
            pool.push(row);
          continue;
        }
        list.forEach((post, idx) => {
          if (
            hasBlockWord(
              [post.text, row.channel.title, row.channel.username],
              blockWords,
            )
          )
            return;
          if (!blockOnly && filter && isAdPost(post.text, filter)) return;
          // 다시 올리기(bump)는 가장 최근 글에만 ("방금")
          const bumped = idx === 0 && Boolean(row.bumped);
          const at = bumped
            ? (row.lastPostAt as Date)
            : new Date(post.postedAt);
          if (since && at < since) return;
          const item: FeedRow = { ...row, lastPostAt: at, bumped, post };
          if (after(item)) pool.push(item);
        });
      }
      // 아직 안 읽은 방들의 글은 이 시각보다 새로울 수 없다
      const next = rows[i];
      emit(next ? (next.lastPostAt as Date).getTime() : null);
    }
    emit(null);
    const last = items[items.length - 1];
    const nextCursor =
      items.length >= limit && last?.lastPostAt
        ? `${last.lastPostAt.toISOString()}::${feedItemKey(last)}`
        : null;
    return { items, nextCursor };
  }

  /** 어드민 홈 피드 방 고르기: 회원에게 보이는 채널을 검색·카테고리로 찾는다 */
  async adminFeedRooms(opts: {
    q?: string;
    category?: string;
    pickedOnly?: boolean;
    limit?: number;
  }) {
    const limit = Math.min(Math.max(opts.limit ?? 60, 1), 200);
    // 무거운 부분(전체 방 + 방별 최근 글 시각)은 2분 동안 다시 쓰고, 고른 표시만 새로 읽는다
    const base = await this.adminFeedBase();
    const pickedRowsNow = await this.channelRepository.find({
      select: ['id', 'feedBumpMinutes'],
      where: { feedPicked: true },
    });
    const pickedIds = new Set(pickedRowsNow.map((c) => c.id));
    const bumpById = new Map(
      pickedRowsNow.map((c) => [c.id, c.feedBumpMinutes ?? null]),
    );
    let channels = base.channels.map((c) => ({
      ...c,
      feedPicked: pickedIds.has(c.id),
    })) as typeof base.channels;
    const lastAt = base.lastAt;
    const pickedTotal = channels.filter((c) => c.feedPicked).length;
    if (opts.pickedOnly) channels = channels.filter((c) => c.feedPicked);
    if (opts.category)
      channels = channels.filter((c) => c.category === opts.category);
    const q = (opts.q ?? '').trim().toLowerCase();
    if (q) {
      channels = channels.filter(
        (c) =>
          (c.title ?? '').toLowerCase().includes(q) ||
          (c.username ?? '').toLowerCase().includes(q) ||
          (c.link ?? '').toLowerCase().includes(q),
      );
    }
    // 최근 30일 글이 없는 방은 찾기 목록에서 뺀다 (고른 방 목록에는 그대로 둬서 뺄 수 있게)
    // 방 찾기에는 이미 고른 방(홈에 나오는 방)은 빼고, 최근 30일 글이 있는 방만
    // (고른 방은 [고른 방] 목록에서 보고 뺄 수 있다)
    // 이름·아이디로 찾을 때는 아직 글이 안 모인 새 방도 보여 준다 (고르면 5분마다 새 글을 확인한다)
    if (!opts.pickedOnly)
      channels = channels.filter(
        (c) => !c.feedPicked && (q ? true : lastAt.has(c.id)),
      );
    const total = channels.length;
    channels.sort(
      (a, b) =>
        (lastAt.get(b.id) ?? 0) - (lastAt.get(a.id) ?? 0) ||
        (b.memberCount ?? 0) - (a.memberCount ?? 0),
    );
    const page = channels.slice(0, limit);
    const posts = await this.latestPostsFor(page.map((c) => c.id));
    return {
      pickedTotal,
      total,
      items: page.map((c) => ({
        id: c.id,
        title: c.title,
        username: c.username ?? extractTelegramUsernameFromLink(c.link),
        link: c.link,
        avatarUrl: this.channelsService.getListAvatarUrl(c),
        category: c.category,
        memberCount: c.memberCount,
        feedPicked: c.feedPicked,
        feedBumpMinutes: bumpById.get(c.id) ?? null,
        linkType: c.linkType,
        // 12/21: 수집이 막힌 고른 방을 어드민에서 바로 볼 수 있게 (알림 대신)
        collectWarning:
          c.feedPicked && c.collectStatus === 'failed' && c.collectError
            ? collectErrorText(c.collectError).text
            : null,
        latestPost: posts.get(c.id) ?? null,
      })),
    };
  }

  private adminFeedBaseCache: {
    at: number;
    data: { channels: Channel[]; lastAt: Map<string, number> };
  } | null = null;

  /** 홈 피드 방 고르기 목록의 바탕: 회원에게 보이는 채널(성인 포함) + 방별 최근 30일 글 시각 */
  private adminFeedBaseLoading: Promise<{
    channels: Channel[];
    lastAt: Map<string, number>;
  }> | null = null;

  private async adminFeedBase() {
    const cache = this.adminFeedBaseCache;
    const age = cache ? Date.now() - cache.at : Infinity;
    // 2분 안이면 그대로, 15분 안이면 일단 예전 값을 주고 뒤에서 새로 만든다 (기다리지 않게)
    if (cache && age < 120_000) return cache.data;
    if (cache && age < 15 * 60_000) {
      void this.loadAdminFeedBase().catch(() => undefined);
      return cache.data;
    }
    return this.loadAdminFeedBase();
  }

  /** 서버가 켜진 뒤와 5분마다 미리 만들어 둔다 → 어드민이 처음 열 때도 기다리지 않음 */
  @Cron('*/5 * * * *')
  warmAdminFeedBase() {
    void this.loadAdminFeedBase().catch(() => undefined);
  }

  private loadAdminFeedBase() {
    if (!this.adminFeedBaseLoading)
      this.adminFeedBaseLoading = this.buildAdminFeedBase().finally(() => {
        this.adminFeedBaseLoading = null;
      });
    return this.adminFeedBaseLoading;
  }

  private async buildAdminFeedBase() {
    const all = await this.channelRepository.find({
      where: { status: ChannelStatus.ACTIVE, linkType: LinkType.CHANNEL },
    });
    const channels = selectMemberVisibleRows(all, ADULT_CATEGORY);
    const recent = await this.postRepository
      .createQueryBuilder('post')
      .select('post.channel_id', 'channelId')
      .addSelect('MAX(post.posted_at)', 'lastAt')
      .where('post.posted_at >= :since', {
        since: new Date(Date.now() - 30 * 86_400_000),
      })
      .andWhere('post.deleted_at IS NULL')
      .andWhere("post.media_type <> 'service'")
      .groupBy('post.channel_id')
      .getRawMany<Record<string, unknown>>();
    const lastAt = new Map<string, number>();
    for (const r of recent) {
      const raw = r.lastAt ?? r.lastat ?? r.last_at;
      const ms = raw ? new Date(raw as string | Date).getTime() : NaN;
      if (Number.isFinite(ms))
        lastAt.set(asText(r.channelId ?? r.channel_id), ms);
    }
    const data = { channels, lastAt };
    this.adminFeedBaseCache = { at: Date.now(), data };
    return data;
  }

  /** 고른 방 다시 올리기 (분, null 이면 끔) */
  async setFeedBump(id: string, minutes: number | null) {
    const result = await this.channelRepository.update(
      { id },
      { feedBumpMinutes: minutes },
    );
    if (!result.affected) throw new NotFoundException('방을 찾지 못했어요.');
    this.clearFeedCache();
    this.adminFeedBaseCache = null;
    return { id, feedBumpMinutes: minutes };
  }

  /** 12/16 복구: page:unknown 으로 "채널·그룹 아님"이 된 방을 다시 정상으로 */
  async restoreUnknownInvalid() {
    const rows = await this.channelRepository.find({
      where: { collectStatus: 'invalid', collectError: 'page:unknown' },
      select: ['id', 'title', 'feedPicked'],
    });
    if (rows.length > 0) {
      await this.channelRepository.update(
        rows.map((r) => r.id),
        { collectStatus: 'ok', collectError: null, nextCollectAt: null },
      );
    }
    this.clearFeedCache();
    this.clearPublicCaches();
    this.adminFeedBaseCache = null;
    return {
      restored: rows.length,
      picked: rows.filter((r) => r.feedPicked).length,
      titles: rows.map((r) => r.title).slice(0, 50),
    };
  }

  /** 홈 피드에 넣기/빼기 */
  async setFeedPicked(id: string, picked: boolean) {
    const result = await this.channelRepository.update(
      { id },
      picked
        ? { feedPicked: true }
        : { feedPicked: false, feedBumpMinutes: null },
    );
    if (!result.affected) throw new NotFoundException('방을 찾지 못했어요.');
    this.clearFeedCache();
    return { id, feedPicked: picked };
  }

  /** 그룹마다 저장된 대화(개인정보 가림) 중 가장 최근 글 하나 (최근 30일) */
  private async latestGroupMessagesFor(groupIds: string[]) {
    const map = new Map<
      string,
      {
        messageId: number;
        text: string | null;
        mediaType: string;
        views: number | null;
        postedAt: string;
      }
    >();
    if (groupIds.length === 0 || !this.groupMessageRepository) return map;
    const rows = await this.groupMessageRepository
      .createQueryBuilder('m')
      .where('m.channelId IN (:...ids)', { ids: groupIds })
      .andWhere('m.postedAt >= :since', {
        since: new Date(Date.now() - 30 * 86_400_000),
      })
      .orderBy('m.postedAt', 'DESC')
      .addOrderBy('m.messageId', 'DESC')
      .getMany();
    for (const m of rows) {
      if (map.has(m.channelId)) continue;
      if (!m.text && (m.mediaType === 'text' || m.mediaType === 'service'))
        continue;
      map.set(m.channelId, {
        messageId: m.messageId,
        text: m.text,
        mediaType: m.mediaType,
        views: null,
        postedAt: new Date(m.postedAt).toISOString(),
      });
    }
    return map;
  }

  /** 채널마다 지워지지 않은 가장 최근 글 하나 */
  private async latestPostsFor(channelIds: string[]) {
    const lists = await this.recentPostsFor(channelIds, 1);
    const map = new Map<string, LatestFeedPost>();
    lists.forEach((list, id) => {
      if (list[0]) map.set(id, list[0]);
    });
    return map;
  }

  /** 채널마다 지워지지 않은 최근 글 n개 (새 글 먼저) — 홈 피드 "글 하나당 한 줄" (12/16) */
  private async recentPostsFor(channelIds: string[], n: number) {
    const map = new Map<string, LatestFeedPost[]>();
    if (channelIds.length === 0) return map;
    // 방마다 최근 16개만 가져온다 (앨범 사진이 여러 줄이라 넉넉히) (예전엔 30일치 글을 전부 읽어서 방 고르기가 7~9초 걸렸다)
    const ranked = this.postRepository
      .createQueryBuilder('p')
      .select('p.channel_id', 'channelId')
      .addSelect('p.message_id', 'messageId')
      .addSelect('p.text_excerpt', 'textExcerpt')
      .addSelect('p.media_type', 'mediaType')
      .addSelect('p.views', 'views')
      .addSelect('p.posted_at', 'postedAt')
      .addSelect(
        'ROW_NUMBER() OVER (PARTITION BY p.channel_id ORDER BY p.posted_at DESC, p.message_id DESC)',
        'rn',
      )
      .where('p.channel_id IN (:...ids)', { ids: channelIds })
      .andWhere('p.deleted_at IS NULL')
      .andWhere('p.posted_at >= :since', {
        since: new Date(Date.now() - 30 * 86_400_000),
      });
    const rows = await this.postRepository.manager
      .createQueryBuilder()
      .select('t.*')
      .from(`(${ranked.getQuery()})`, 't')
      .where('t.rn <= 30')
      .setParameters(ranked.getParameters())
      .getRawMany<{
        channelId: string;
        messageId: number;
        textExcerpt: string | null;
        mediaType: string;
        views: number | null;
        postedAt: string | Date;
        rn: number;
      }>();
    const posts = rows
      .map((r) => ({
        channelId: r.channelId,
        messageId: Number(r.messageId),
        textExcerpt: r.textExcerpt,
        mediaType: r.mediaType,
        views: r.views == null ? null : Number(r.views),
        postedAt: r.postedAt,
      }))
      .sort(
        (x, y) =>
          new Date(y.postedAt).getTime() - new Date(x.postedAt).getTime() ||
          y.messageId - x.messageId,
      );
    for (const post of posts) {
      const list = map.get(post.channelId) ?? [];
      // 고정·사진 변경 같은 "Service message"(글도 사진도 없는 알림)는 건너뛰고 그 전 글을 쓴다
      if (post.mediaType === 'service') continue;
      if (post.mediaType === 'text' && !post.textExcerpt?.trim()) continue;
      if (post.textExcerpt && SERVICE_TEXT_RE.test(post.textExcerpt.trim()))
        continue;
      // 사진·영상 묶음(앨범)은 같은 시각에 글 번호만 달리 여러 개로 저장됨 → 한 줄로 (글 있는 쪽·앞 번호를 남김)
      const prev = list[list.length - 1];
      if (
        prev &&
        Math.abs(
          new Date(prev.postedAt).getTime() - new Date(post.postedAt).getTime(),
        ) < 1000
      ) {
        if (!prev.text?.trim() || post.textExcerpt?.trim()) {
          list[list.length - 1] = {
            messageId: post.messageId,
            text: post.textExcerpt?.trim() ? post.textExcerpt : prev.text,
            mediaType: post.mediaType,
            views: post.views,
            postedAt: new Date(post.postedAt).toISOString(),
          };
        }
        continue;
      }
      if (list.length >= n) continue;
      list.push({
        messageId: post.messageId,
        text: post.textExcerpt,
        mediaType: post.mediaType,
        views: post.views,
        postedAt: new Date(post.postedAt).toISOString(),
      });
      map.set(post.channelId, list);
    }
    return map;
  }

  private toHomeCard(item: {
    id: string;
    title: string;
    username: string | null;
    link: string;
    avatarUrl: string | null;
    score?: number | null;
    participantsCount: number;
    category: string;
    linkType: string;
    grade?: string | null;
  }) {
    return {
      id: item.id,
      title: item.title,
      username: this.stripAt(item.username),
      link: item.link,
      avatarUrl: item.avatarUrl,
      score: item.score ?? null,
      memberCount: item.participantsCount,
      category: item.category,
      linkType: item.linkType,
      grade: item.grade ?? null,
    };
  }

  private stripAt(username: string | null | undefined): string | null {
    if (!username) return null;
    const u = username.replace(/^@/, '').trim();
    return u || null;
  }

  private rankAdCache = new Map<
    string,
    { expiresAt: number; data: unknown[] }
  >();

  private summaryCache = new Map<
    string,
    { at: number; value: ChannelSummary }
  >();

  /**
   * 목록 카드용 요약(검색·즐겨찾기). 순위·14일 추이·조회·글/사진/영상·언급 수.
   * 카드마다 상세를 부르지 않게 한 번에 최대 30개, 5분 캐시.
   */
  async channelSummaries(idsRaw: string): Promise<ChannelSummary[]> {
    const ids = parseCompareIds(idsRaw).slice(0, 30);
    if (ids.length === 0) return [];
    const now = Date.now();
    const fresh: ChannelSummary[] = [];
    const missing: string[] = [];
    for (const id of ids) {
      const hit = this.summaryCache.get(id);
      if (hit && now - hit.at < 5 * 60_000) fresh.push(hit.value);
      else missing.push(id);
    }
    if (missing.length > 0) {
      const built = await this.buildSummaries(missing);
      for (const item of built) {
        this.summaryCache.set(item.id, { at: now, value: item });
        fresh.push(item);
      }
      if (this.summaryCache.size > 5000) this.summaryCache.clear();
    }
    const order = new Map(ids.map((id, index) => [id, index]));
    return fresh.sort(
      (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    );
  }

  private async buildSummaries(ids: string[]): Promise<ChannelSummary[]> {
    const today = formatKstYmd();
    const pool = await this.loadRankingPool();
    const listable = (c: Channel) =>
      isPublicCollectable(c) &&
      !pool.illegalIds.has(c.id) &&
      isVisibleOnPublicLists(c) &&
      allowAdultInList(c.category) &&
      !isPendingCategory(c.category);
    const ranked = dedupeChannelsByLink([...pool.rows], { prefer: listable })
      .filter(listable)
      .sort((a, b) => this.compareRanking(a, b, 'score'));
    const rankById = new Map(ranked.map((c, index) => [c.id, index + 1]));
    const poolById = new Map(pool.rows.map((c) => [c.id, c]));
    const channels = ids
      .map((id) => poolById.get(id))
      .filter((c): c is Channel => Boolean(c));
    if (channels.length === 0) return [];

    const spark = await this.sparkline14(
      channels.map((c) => c.id),
      today,
    );
    const postRows = await this.postRepository
      .createQueryBuilder('post')
      .select('post.channel_id', 'channelId')
      .addSelect('COUNT(*)', 'total')
      .addSelect(
        "SUM(CASE WHEN post.media_type = 'photo' THEN 1 ELSE 0 END)",
        'photos',
      )
      .addSelect(
        "SUM(CASE WHEN post.media_type = 'video' THEN 1 ELSE 0 END)",
        'videos',
      )
      .addSelect('MAX(post.message_id)', 'maxMessageId')
      .where('post.channel_id IN (:...ids)', { ids: channels.map((c) => c.id) })
      .groupBy('post.channel_id')
      .getRawMany<Record<string, unknown>>();
    const postsById = new Map(
      postRows.map((row) => [
        asText(row.channelId),
        {
          collected: Number(row.total) || 0,
          photos: Number(row.photos) || 0,
          videos: Number(row.videos) || 0,
          maxMessageId: Number(row.maxMessageId) || null,
        },
      ]),
    );

    const result: ChannelSummary[] = [];
    for (const channel of channels) {
      const posts = postsById.get(channel.id);
      const handle = (channel.username ?? '').replace(/^@/, '').toLowerCase();
      // "다른 방에서 언급" 수: 전체 글을 LIKE 로 훑는 무거운 계산이라(방 30개면 최대 165초, 12/7)
      // 화면은 기다리지 않고 저장해 둔 값을 쓰고, 계산은 뒤에서 한 방씩(최근 30일 글만) 한다
      const mentions = this.cachedMentions(channel.id, handle);
      result.push({
        id: channel.id,
        rank: rankById.get(channel.id) ?? null,
        rankTotal: ranked.length,
        score: channel.score,
        grade: channel.grade,
        medianViews7d: channel.medianViews7d,
        viewRate: channel.viewRate,
        memberDelta7d: channel.memberDelta7d ?? null,
        growth7d: channel.growth7d,
        posts7d: channel.posts7d,
        // 채널 글 번호는 1부터 늘어나므로 가장 큰 번호 ≈ 지금까지 올린 글 수(지운 글 포함, "약")
        postsApprox:
          channel.linkType === LinkType.GROUP
            ? null
            : (posts?.maxMessageId ?? null),
        collectedPosts: posts?.collected ?? 0,
        photos: posts?.photos ?? 0,
        videos: posts?.videos ?? 0,
        mentions,
        observedDays: channel.observedDays,
        sparkline14: spark.get(channel.id) ?? [],
      });
    }
    return result;
  }

  private readonly mentionsCache = new Map<
    string,
    { at: number; count: number }
  >();
  private readonly mentionsQueue: { id: string; handle: string }[] = [];
  private mentionsRunning = false;

  private cachedMentions(id: string, handle: string): number {
    const hit = this.mentionsCache.get(id);
    const fresh = hit && Date.now() - hit.at < 24 * 60 * 60 * 1000;
    // 12/7: 최근 30일로 줄여도 LIKE 전체 훑기가 DB 를 붙잡아 화면이 느려져서 잠시 끈다 (MENTIONS_ENABLED=1 이면 켬)
    if (process.env.MENTIONS_ENABLED !== '1') return hit?.count ?? 0;
    if (
      !fresh &&
      handle.length >= 4 &&
      !this.mentionsQueue.some((q) => q.id === id)
    ) {
      if (this.mentionsQueue.length < 500)
        this.mentionsQueue.push({ id, handle });
      void this.drainMentions();
    }
    return hit?.count ?? 0;
  }

  private async drainMentions() {
    if (this.mentionsRunning) return;
    this.mentionsRunning = true;
    try {
      while (this.mentionsQueue.length) {
        const { id, handle } = this.mentionsQueue.shift()!;
        const pattern = `%${handle}%`;
        const row = await this.postRepository
          .createQueryBuilder('post')
          .select('COUNT(DISTINCT post.channel_id)', 'count')
          .where('post.posted_at >= :since', {
            since: new Date(Date.now() - 30 * 86_400_000),
          })
          .andWhere('post.channel_id <> :id', { id })
          .andWhere(
            '(LOWER(post.mentioned_usernames) LIKE :pattern OR LOWER(post.forwarded_from) LIKE :pattern)',
            { pattern },
          )
          .getRawOne<{ count: string | number }>()
          .catch(() => null);
        this.mentionsCache.set(id, {
          at: Date.now(),
          count: Number(row?.count) || 0,
        });
        if (this.mentionsCache.size > 20000) this.mentionsCache.clear();
        // DB 를 혼자 쓰지 않게 잠깐 쉰다
        await new Promise((r) => setTimeout(r, 300));
      }
    } finally {
      this.mentionsRunning = false;
    }
  }

  async compare(idsRaw: string) {
    const ids = parseCompareIds(idsRaw);
    if (ids.length < 1) {
      throw new BadRequestException('ids가 필요합니다.');
    }
    if (ids.length > 3) {
      throw new BadRequestException('비교는 최대 3개입니다.');
    }
    const items = [];
    for (const id of ids) {
      const channel = await this.requireActive(id);
      if (channel.isVisible === false) {
        throw new BadRequestException('노출이 중지된 채널입니다.');
      }
      const detail = await this.buildDetail(channel);
      const stats = await this.getStatsSeries(channel.id, '30');
      items.push({
        id: channel.id,
        title: channel.title,
        username: channel.username,
        score: detail.score,
        grade: detail.grade,
        viewRate: detail.viewRate,
        growth7d: detail.growth7d,
        memberDelta7d: detail.memberDelta7d,
        memberCount: detail.memberCount,
        badges: detail.badges,
        latestScore: detail.latestScore,
        stats: stats.points,
      });
    }
    return { items };
  }

  async listRanking(query: RankingQueryDto) {
    const sort: RankingSort = query.sort ?? 'members';
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
    const today = formatKstYmd();

    const pool = await this.loadRankingPool();
    let channels = [...pool.rows];
    const listable = (c: Channel) =>
      isPublicCollectable(c) &&
      !pool.illegalIds.has(c.id) &&
      (query.includeForeign || isVisibleOnPublicLists(c));
    // 같은 링크는 목록에 나올 수 있는 행을 먼저 대표로 고른다
    channels = dedupeChannelsByLink(channels, { prefer: listable }).filter(
      listable,
    );

    // 카테고리: 하나 또는 쉼표로 여러 개 ("경제,대출" — 카테고리 화면 골라보기, 12/14)
    const wanted = (query.category ?? '')
      .split(',')
      .map((c) => c.trim())
      .filter((c) => c && c !== 'all');
    if (wanted.length > 0) {
      const set = new Set(wanted);
      channels = channels.filter((c) => set.has(c.category));
    } else {
      channels = channels.filter(
        (c) => allowAdultInList(c.category) && !isPendingCategory(c.category),
      );
    }
    if (query.type) {
      channels = channels.filter((c) => c.linkType === query.type);
    }
    if (query.hideLowData) {
      channels = channels.filter(
        (c) => (c.observedDays ?? 0) >= DATA_SHORT_DAYS,
      );
    }
    if (query.verifiedOnly) {
      channels = channels.filter((c) => c.isVerified);
    }
    if (sort === 'rising') {
      channels = channels.filter(
        (c) => (c.memberCount ?? 0) >= RISING_MIN_MEMBERS && c.growth7d != null,
      );
    }

    channels.sort((a, b) => this.compareRanking(a, b, sort));
    // 이름이 같은 방(같은 방의 다른 주소 등)은 순위가 높은 하나만
    channels = dedupeByTitle(channels);
    const slice = sliceRankingPage(channels, query.offset, limit);

    return this.toRankingItems(slice, this.countByCategory(channels), today);
  }

  /** 순위 목록 한 줄 모양으로 바꾼다 (순위 목록·순위 광고 공용) */
  private async toRankingItems(
    slice: Channel[],
    categoryCounts: Map<string, number>,
    today: string,
  ) {
    const latestScores = await this.latestScoresByChannel(
      slice.map((c) => c.id),
    );
    const sparkByChannel = await this.sparkline14(
      slice.map((c) => c.id),
      today,
    );

    return slice.map((channel) => {
      const score = latestScores.get(channel.id) ?? null;
      const badges = buildChannelBadges({
        viewRate: channel.viewRate,
        firstObservedAt: channel.firstObservedAt,
        createdAt: channel.createdAt,
        observedDays: channel.observedDays,
        categoryRank: score?.categoryRank ?? null,
        categoryCount: categoryCounts.get(channel.category) ?? 0,
        manipulationSuspected: score?.manipulationSuspected ?? false,
        memberSurgeSuspected: isMemberSurgeSuspected(channel),
        todayYmd: today,
      });
      return {
        id: channel.id,
        title: channel.title,
        username: channel.username
          ? `@${channel.username}`
          : extractTelegramUsernameFromLink(channel.link),
        link: channel.link,
        avatarUrl: this.channelsService.getListAvatarUrl(channel),
        participantsCount: channel.memberCount ?? 0,
        recommendCount: channel.recommendCount,
        category: channel.category,
        linkType: channel.linkType,
        source: 'database' as const,
        score: channel.score,
        grade: channel.grade,
        viewRate: channel.viewRate,
        /** 채널: 7일 글 수 · 그룹: 7일 대화(메시지) 수 */
        posts7d: channel.posts7d ?? null,
        growth7d: channel.growth7d,
        memberDelta7d: channel.memberDelta7d ?? null,
        isVerified: Boolean(channel.isVerified),
        impersonation: Boolean(channel.impersonation),
        badges,
        sparkline14: sparkByChannel.get(channel.id) ?? [],
        createdOn: channel.createdOn
          ? new Date(channel.createdOn).toISOString()
          : null,
      };
    });
  }

  /**
   * 순위 광고: 이 목록(카테고리·채널/그룹)의 1~5위 자리에 넣을 광고.
   * 전체 광고는 모든 카테고리 목록에, 카테고리 광고는 그 카테고리 목록에만.
   * 30초 캐시. 목록에 나올 수 없는 방(숨김·불법 의심 등)은 빼고 보낸다.
   */
  async listRankAds(category?: string, type?: LinkType) {
    const key = `${category ?? 'all'}:${type ?? ''}`;
    const hit = this.rankAdCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.data;

    const now = new Date();
    const live = (
      await this.rankAdRepository.find({ where: { isActive: true } })
    ).filter((ad) => isBannerLive(ad, now));
    const isAll = !category || category === 'all';
    const globalAds = live.filter((ad) => ad.scope === 'global');
    const categoryAds = isAll
      ? []
      : live.filter(
          (ad) => ad.scope === 'category' && ad.category === category,
        );

    const pool = await this.loadRankingPool();
    const byId = new Map(pool.rows.map((c) => [c.id, c]));
    const usable = (ad: RankAd) => {
      const c = byId.get(ad.channelId);
      if (!c || pool.illegalIds.has(c.id) || !isPublicCollectable(c))
        return false;
      if (type && c.linkType !== type) return false;
      // 전체 목록에서는 성인·분류 대기 방을 넣지 않는다 (일반 목록 규칙과 같게)
      if (
        isAll &&
        (!allowAdultInList(c.category) || isPendingCategory(c.category))
      )
        return false;
      return true;
    };
    const slots = composeAdSlots(
      globalAds.filter(usable),
      categoryAds.filter(usable),
    );
    const ordered = [...slots.entries()].sort((a, b) => a[0] - b[0]);
    const channels = ordered.map(([, ad]) => byId.get(ad.channelId) as Channel);
    const items = await this.toRankingItems(
      channels,
      this.countByCategory(pool.rows),
      formatKstYmd(),
    );
    const data = ordered.map(([slot, ad], index) => ({
      adId: ad.id,
      slot,
      scope: ad.scope,
      channel: items[index],
    }));
    this.rankAdCache.set(key, { expiresAt: Date.now() + 30_000, data });
    return data;
  }

  async clickRankAd(id: string) {
    await this.rankAdRepository.increment({ id }, 'clicks', 1);
  }

  private compareRanking(a: Channel, b: Channel, sort: RankingSort): number {
    const num = (v: number | null | undefined) => v ?? -Infinity;
    const date = (v: Date | null | undefined) => (v ? v.getTime() : 0);
    switch (sort) {
      case 'score':
        return (
          num(b.score) - num(a.score) ||
          (b.memberCount ?? 0) - (a.memberCount ?? 0)
        );
      case 'views':
        return num(b.medianViews7d) - num(a.medianViews7d);
      case 'viewRate':
        return num(b.viewRate) - num(a.viewRate);
      case 'rising':
      case 'growth7d':
        return num(b.growth7d) - num(a.growth7d);
      case 'growth24h':
        return num(b.growth24h) - num(a.growth24h);
      case 'growth30d':
        return num(b.growth30d) - num(a.growth30d);
      case 'activity':
        return num(b.posts7d) - num(a.posts7d);
      case 'newest':
        return (
          date(b.firstObservedAt ?? b.createdAt) -
          date(a.firstObservedAt ?? a.createdAt)
        );
      case 'members':
      default:
        return (
          (b.memberCount ?? 0) - (a.memberCount ?? 0) ||
          b.recommendCount - a.recommendCount
        );
    }
  }

  private async buildDetail(channel: Channel) {
    const today = formatKstYmd();
    const latest = await this.latestScore(channel.id);
    const categoryCount = await this.channelRepository.count({
      where: { status: ChannelStatus.ACTIVE, category: channel.category },
    });
    const badges: ChannelBadge[] = buildChannelBadges({
      viewRate: channel.viewRate,
      firstObservedAt: channel.firstObservedAt,
      createdAt: channel.createdAt,
      observedDays: channel.observedDays,
      categoryRank: latest?.categoryRank ?? null,
      categoryCount,
      manipulationSuspected: latest?.manipulationSuspected ?? false,
      memberSurgeSuspected: isMemberSurgeSuspected(channel),
      todayYmd: today,
    });

    const linkedChat = await this.buildLinkedChat(channel);

    return {
      id: channel.id,
      title: channel.title,
      username: channel.username,
      link: channel.link,
      linkType: channel.linkType,
      createdOn: channel.createdOn
        ? new Date(channel.createdOn).toISOString()
        : null,
      linkedChat,
      category: channel.category,
      description: channel.description,
      avatarUrl: this.channelsService.getListAvatarUrl(channel),
      memberCount: channel.memberCount,
      firstObservedAt: channel.firstObservedAt?.toISOString() ?? null,
      lastCollectedAt: channel.lastCollectedAt?.toISOString() ?? null,
      observedDays: channel.observedDays,
      score: channel.score,
      grade: channel.grade,
      viewRate: channel.viewRate,
      growth24h: channel.growth24h,
      growth7d: channel.growth7d,
      growth30d: channel.growth30d,
      memberDelta24h: channel.memberDelta24h ?? null,
      memberDelta7d: channel.memberDelta7d ?? null,
      memberDelta30d: channel.memberDelta30d ?? null,
      medianViews7d: channel.medianViews7d,
      posts7d: channel.posts7d,
      activity7d: channel.posts7d,
      collectStatus: channel.collectStatus,
      isVisible: channel.isVisible !== false,
      isVerified: Boolean(channel.isVerified),
      impersonation: Boolean(channel.impersonation),
      verifiedAt: channel.verifiedAt?.toISOString() ?? null,
      latestScore: latest
        ? {
            scoredOn: latest.scoredOn,
            total: latest.total,
            grade: latest.grade,
            scaleScore: latest.scaleScore,
            viewRateScore: latest.viewRateScore,
            activityScore: latest.activityScore,
            growthScore: latest.growthScore,
            manipulationSuspected: latest.manipulationSuspected,
            overallRank: latest.overallRank,
            categoryRank: latest.categoryRank,
          }
        : null,
      badges,
    };
  }

  /**
   * 채널이면 연결된 대화방, 그룹이면 부모 채널. MTProto 로 확인된 것만.
   * 우리 DB 에 회원에게 보여도 되는 행이 있으면 그 행으로 연결하고, 없으면 이름만 보여준다.
   */
  private async buildLinkedChat(channel: Channel) {
    if (channel.linkedChatTelegramId == null) return null;
    const role = channel.linkType === LinkType.GROUP ? 'parent' : 'discussion';
    const rows = await this.channelRepository
      .createQueryBuilder('c')
      .where('c.status = :status', { status: ChannelStatus.ACTIVE })
      .andWhere('c.id <> :self', { self: channel.id })
      .andWhere('c.telegramChatId IN (:...ids)', {
        ids: telegramChatIdVariants(channel.linkedChatTelegramId),
      })
      .getMany();
    const row = pickBestMemberRow(rows);
    const visible = row && isMemberVisible(row) ? row : null;
    const username = visible?.username ?? channel.linkedChatUsername ?? null;
    return {
      role,
      title: visible?.title ?? channel.linkedChatTitle ?? null,
      username,
      channelId: visible?.id ?? null,
      memberCount: visible?.memberCount ?? null,
      isPrivate: !username,
      createdOn: channel.linkedChatCreatedOn
        ? new Date(channel.linkedChatCreatedOn).toISOString()
        : null,
    };
  }

  private async latestScore(channelId: string): Promise<ChannelScore | null> {
    return this.scoreRepository.findOne({
      where: { channelId },
      order: { scoredOn: 'DESC' },
    });
  }

  private async latestScoresByChannel(
    ids: string[],
  ): Promise<Map<string, ChannelScore>> {
    const map = new Map<string, ChannelScore>();
    if (ids.length === 0) return map;
    const scores = await this.scoreRepository.find({
      where: { channelId: In(ids) },
      order: { scoredOn: 'DESC' },
    });
    for (const score of scores) {
      if (!map.has(score.channelId)) map.set(score.channelId, score);
    }
    return map;
  }

  private countByCategory(channels: Channel[]): Map<string, number> {
    const map = new Map<string, number>();
    for (const ch of channels) {
      map.set(ch.category, (map.get(ch.category) ?? 0) + 1);
    }
    return map;
  }

  private async sparkline14(
    ids: string[],
    today: string,
  ): Promise<Map<string, (number | null)[]>> {
    const result = new Map<string, (number | null)[]>();
    if (ids.length === 0) return result;
    const start = addKstDays(today, -13);
    const snaps = await this.snapshotRepository.find({
      where: { channelId: In(ids), capturedOn: MoreThanOrEqual(start) },
    });
    const byChannel = new Map<string, Map<string, number>>();
    for (const snap of snaps) {
      let days = byChannel.get(snap.channelId);
      if (!days) {
        days = new Map();
        byChannel.set(snap.channelId, days);
      }
      days.set(snap.capturedOn, snap.memberCount);
    }
    for (const id of ids) {
      const days = byChannel.get(id);
      const series: (number | null)[] = [];
      for (let i = 0; i < 14; i += 1) {
        const date = addKstDays(start, i);
        series.push(days?.get(date) ?? null);
      }
      result.set(id, series);
    }
    return result;
  }

  private async requireActive(id: string): Promise<Channel> {
    const channel = await this.channelRepository.findOne({
      where: { id, status: ChannelStatus.ACTIVE },
    });
    // 마약 카테고리 방은 회원 화면에서 상세·글·통계 모두 없음으로
    if (!channel || isAdminOnlyCategory(channel.category)) {
      throw new NotFoundException('채널을 찾을 수 없습니다.');
    }
    return channel;
  }
}

/** 고른 방 아래 자동 피드 쪽 커서 표시 */
const FEED_AUTO_CURSOR = 'auto~';

type FeedRow = {
  channel: Channel;
  lastPostAt: Date | null;
  activityKind: 'post' | 'members';
  bumped?: boolean;
  /** 이 줄에 보여 줄 글 (글 하나당 한 줄) */
  post?: LatestFeedPost;
};

/** 홈 피드에서 방 하나가 보여 줄 최근 글 수 (12/16 사장님: 우선 3개) */
const FEED_POSTS_PER_ROOM = 3;
/** 같은 방 글은 이 간격 안에 여러 개면 가장 최근 것만 (12/16 사장님: 10분 — 자주 올리는 방 도배 방지) */
const FEED_ROOM_GAP_MS = 10 * 60 * 1000;

/** 새 글부터 보며, 앞서 남긴 글과 10분 넘게 떨어진 글만 남기고 최대 3개 */
export function spacedFeedPosts<T extends { postedAt: string }>(
  list: T[],
): T[] {
  const out: T[] = [];
  let lastAt: number | null = null;
  for (const post of list) {
    const at = new Date(post.postedAt).getTime();
    if (lastAt != null && lastAt - at < FEED_ROOM_GAP_MS) continue;
    out.push(post);
    lastAt = at;
    if (out.length >= FEED_POSTS_PER_ROOM) break;
  }
  return out;
}

/** 피드 줄 키: 방 id + 글 번호 (커서·같은 시각 정렬용, 글 번호는 0을 채워 글자순 = 숫자순) */
function feedItemKey(row: FeedRow): string {
  const m = row.post
    ? String(row.post.messageId).padStart(10, '0')
    : '0000000000';
  return `${row.channel.id}:${m}`;
}

function compareFeedRows(a: FeedRow, b: FeedRow): number {
  const dt =
    (b.lastPostAt as Date).getTime() - (a.lastPostAt as Date).getTime();
  if (dt !== 0) return dt;
  const ka = feedItemKey(a);
  const kb = feedItemKey(b);
  return ka < kb ? 1 : ka > kb ? -1 : 0;
}

function parseFeedCursor(
  raw: string | undefined,
): { at: number; id: string } | null {
  if (!raw?.trim()) return null;
  const sep = raw.lastIndexOf('::');
  if (sep <= 0) return null;
  const at = new Date(raw.slice(0, sep)).getTime();
  const id = raw.slice(sep + 2);
  if (!id || Number.isNaN(at)) return null;
  return { at, id };
}
