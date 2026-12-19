import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { Channel } from '../channels/channel.entity';
import { PostSearchLog } from './post-search-log.entity';
import { describeMemberPageVisibility } from './public-list-visibility.logic';
import {
  doubleChars,
  likePattern,
  makeSnippet,
  normalizePostQuery,
  postQueryLength,
} from './post-search.logic';
export { normalizePostQuery, postQueryLength } from './post-search.logic';

/** 글 검색: 띄어쓰기를 뺀 글자 수가 이만큼 이상이어야 한다 (두 글자는 색인을 못 써서 느림 — 사장님 결정 12/9) */
export const POST_SEARCH_MIN_CHARS = 2;
/** 2글자는 빠른 검색 색인(3글자 단위)을 못 써서 최근 이 날짜만 찾는다 */
export const SHORT_QUERY_DAYS = 90;
function shortSince(q: string): Date | null {
  return postQueryLength(q) < 3
    ? new Date(Date.now() - SHORT_QUERY_DAYS * 86_400_000)
    : null;
}
/**
 * 두 글자 검색어는 글자 조각(3글자) 색인을 못 쓴다. 그 색인을 타면 색인 전체를 뒤져 10~50초 걸렸다(12/19).
 * 그래서 짧은 검색어는:
 *  - 두 글자 색인(글자를 두 번씩 쓴 칸의 조각 색인)이 다 만들어졌으면 그걸 쓴다 ("문신" → "문문신신")
 *  - 아직이면 칸을 식으로 감싸 3글자 색인을 피하고, 날짜 색인으로 최신 글부터 훑는다
 */
const DOUBLED = (col: string) => `regexp_replace(${col}, '(.)', '\\1\\1', 'g')`;
function textExpr(col: string, short: boolean, bi = false): string {
  if (short && bi) return DOUBLED(col);
  return short ? `(${col} || '')` : col;
}
/** 두 글자 색인 이름 */
export const BI_INDEXES = {
  posts: 'idx_channel_posts_search_bi',
  groups: 'idx_group_messages_text_bi',
} as const;
const BI_INDEX_SQL = {
  posts: `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${BI_INDEXES.posts} ON channel_posts USING gin ((${DOUBLED('search_text')}) gin_trgm_ops)`,
  groups: `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${BI_INDEXES.groups} ON group_messages USING gin ((${DOUBLED('text')}) gin_trgm_ops)`,
};
const PAGE_SIZE = 20;
const FETCH_EACH = 60;
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;
/** 개수는 여기까지만 센다 (넘으면 화면에 999+) */
export const COUNT_CAP = 1000;
/** 결과에서 늘 빼는 카테고리 */
const EXCLUDED_CATEGORIES = ['마약', '성인', '분류대기'];
const HIDDEN_COLLECT = ['invalid', 'gone', 'merged', 'invite_expired'];

export type PostSearchItem = {
  kind: 'channel' | 'group';
  channel: {
    id: string;
    title: string;
    username: string | null;
    link: string;
    linkType: string;
    category: string;
    avatarUrl: string | null;
    memberCount: number | null;
    /** 사칭 주의 (12/16) */
    impersonation: boolean;
  };
  messageId: number;
  postedAt: string;
  views: number | null;
  snippet: string;
  /** 글로 바로 가는 링크 (공개 방) — 비공개 방은 방 링크 */
  url: string;
};

export type PostSearchResult = {
  items: PostSearchItem[];
  nextBefore: string | null;
  tookMs: number;
};

type RawRow = {
  kind: 'channel' | 'group';
  channel_id: string;
  message_id: number;
  posted_at: Date | string;
  views: number | null;
  text: string | null;
};

@Injectable()
export class PostSearchService {
  private readonly logger = new Logger(PostSearchService.name);
  private cache = new Map<string, { at: number; value: PostSearchResult }>();

  constructor(
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    @InjectRepository(PostSearchLog)
    private readonly logs: Repository<PostSearchLog>,
  ) {}

  private biCache: {
    at: number;
    value: { posts: boolean; groups: boolean };
  } | null = null;
  private biBuilding = false;

  /** 두 글자 색인이 다 만들어졌는지 (만드는 중·실패한 색인은 쓰지 않는다). 1분 기억 */
  async biReady(): Promise<{ posts: boolean; groups: boolean }> {
    if (this.biCache && Date.now() - this.biCache.at < 60_000)
      return this.biCache.value;
    let value = { posts: false, groups: false };
    try {
      const rows = (await this.channels.query(
        `SELECT c.relname AS name, i.indisvalid AND i.indisready AS ok
           FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
          WHERE c.relname IN ($1, $2)`,
        [BI_INDEXES.posts, BI_INDEXES.groups],
      )) as { name: string; ok: boolean }[];
      const ok = (n: string) => rows.some((r) => r.name === n && r.ok);
      value = { posts: ok(BI_INDEXES.posts), groups: ok(BI_INDEXES.groups) };
    } catch {
      /* sqlite 등: 없음 */
    }
    this.biCache = { at: Date.now(), value };
    return value;
  }

  /** 어드민: 두 글자 색인 상태 (만드는 중이면 진행률) */
  async biStatus() {
    const ready = await this.biReady();
    let progress: { phase: string; done: number; total: number }[] = [];
    try {
      progress = (
        (await this.channels.query(
          `SELECT phase, blocks_done, blocks_total, tuples_done, tuples_total FROM pg_stat_progress_create_index`,
        )) as Record<string, string>[]
      ).map((r) => ({
        phase: r.phase,
        done: Number(r.blocks_done) || Number(r.tuples_done) || 0,
        total: Number(r.blocks_total) || Number(r.tuples_total) || 0,
      }));
    } catch {
      /* 무시 */
    }
    return { ready, building: this.biBuilding, progress };
  }

  /**
   * 두 글자 색인 만들기. 서비스를 멈추지 않는 방식(CONCURRENTLY)이라 10~30분 걸린다.
   * 실패해서 반쯤 만들어진 색인이 남아 있으면 지우고 다시 만든다.
   */
  async buildBiIndexes(): Promise<{ started: boolean; reason?: string }> {
    if (this.biBuilding) return { started: false, reason: 'already_building' };
    if (String(this.channels.manager.connection.options.type) !== 'postgres')
      return { started: false, reason: 'not_postgres' };
    const ready = await this.biReady();
    if (ready.posts && ready.groups)
      return { started: false, reason: 'already_ready' };
    this.biBuilding = true;
    void (async () => {
      const runner = this.channels.manager.connection.createQueryRunner();
      try {
        await runner.connect();
        await runner.query('SET statement_timeout = 0');
        // 작은 것(그룹 대화) 먼저, 그다음 게시글
        for (const key of ['groups', 'posts'] as const) {
          if ((await this.biReadyFresh())[key]) continue;
          await runner.query(
            `DROP INDEX CONCURRENTLY IF EXISTS ${BI_INDEXES[key]}`,
          );
          const started = Date.now();
          this.logger.log(`두 글자 색인 만들기 시작: ${BI_INDEXES[key]}`);
          await runner.query(BI_INDEX_SQL[key]);
          this.logger.log(
            `두 글자 색인 완료: ${BI_INDEXES[key]} (${Math.round((Date.now() - started) / 1000)}초)`,
          );
        }
      } catch (error) {
        this.logger.warn(
          `두 글자 색인 만들기 실패: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        this.biBuilding = false;
        this.biCache = null;
        this.cache.clear();
        this.countCache.clear();
        await runner.release().catch(() => undefined);
      }
    })();
    return { started: true };
  }

  /** 사장님 결정(12/19): 두 글자 색인은 사람이 적은 새벽 5:10 에 만든다 (이미 있으면 아무것도 안 함) */
  @Cron('10 5 * * *', { timeZone: 'Asia/Seoul' })
  async nightlyBiIndex(): Promise<void> {
    const r = await this.buildBiIndexes().catch(() => null);
    if (r?.started) this.logger.log('새벽 두 글자 색인 만들기 시작');
  }

  private async biReadyFresh() {
    this.biCache = null;
    return this.biReady();
  }

  /** 글자 조각 색인이 만들어졌는지 (어드민 확인용) */
  async indexStatus(): Promise<{ posts: boolean; groups: boolean }> {
    try {
      const rows = (await this.channels.query(
        "SELECT indexname FROM pg_indexes WHERE indexname IN ('idx_channel_posts_search_trgm','idx_group_messages_text_trgm')",
      )) as { indexname: string }[];
      const names = new Set(rows.map((r) => r.indexname));
      return {
        posts: names.has('idx_channel_posts_search_trgm'),
        groups: names.has('idx_group_messages_text_trgm'),
      };
    } catch {
      return { posts: false, groups: false };
    }
  }

  /** 글 목록 SQL (검색·점검 같이 씀) */
  private listQuery(
    q: string,
    beforeDate: Date | null,
    bi: { posts: boolean; groups: boolean } = { posts: false, groups: false },
  ): { sql: string; params: unknown[] } {
    const short = shortSince(q) != null;
    const pattern = likePattern(q);
    const params: unknown[] = [pattern, EXCLUDED_CATEGORIES, HIDDEN_COLLECT];
    // 두 글자 색인용 검색어 ("문신" → "%문문신신%"). 쓰지 않는 $번호가 있으면 PG 가 오류를 내므로 쓸 때만 넣는다
    let biParam = '$1';
    if (short && bi.posts && bi.groups) {
      params[0] = likePattern(doubleChars(q)); // 둘 다 두 글자 색인 → $1 을 바꿔 쓴다
    } else if (short && (bi.posts || bi.groups)) {
      params.push(likePattern(doubleChars(q)));
      biParam = `$${params.length}`;
    }
    let beforeSql = '';
    if (beforeDate) {
      params.push(beforeDate);
      beforeSql = `AND x.posted_at < $${params.length}`;
    }
    const since = shortSince(q);
    if (since) {
      params.push(since);
      beforeSql += ` AND x.posted_at >= $${params.length}`;
    }
    const channelFilter = `c.status = 'active' AND (c.is_visible IS NULL OR c.is_visible = true)
         AND c.category <> ALL($2) AND (c.collect_status IS NULL OR c.collect_status <> ALL($3))`;
    return {
      sql: `(SELECT 'channel' AS kind, x.channel_id, x.message_id, x.posted_at, x.views, x.search_text AS text
          FROM channel_posts x JOIN channels c ON c.id = x.channel_id
         WHERE ${textExpr('x.search_text', short, bi.posts)} ILIKE ${short && bi.posts ? biParam : '$1'} AND x.deleted_at IS NULL ${beforeSql} AND ${channelFilter}
         ORDER BY x.posted_at DESC LIMIT ${FETCH_EACH})
       UNION ALL
       (SELECT 'group' AS kind, x.channel_id, x.message_id, x.posted_at, NULL AS views, x.text
          FROM group_messages x JOIN channels c ON c.id = x.channel_id
         WHERE ${textExpr('x.text', short, bi.groups)} ILIKE ${short && bi.groups ? biParam : '$1'} ${beforeSql} AND ${channelFilter}
         ORDER BY x.posted_at DESC LIMIT ${FETCH_EACH})`,
      params,
    };
  }

  /** 어드민 점검: 글 검색이 왜 느린지 DB 실행 계획을 그대로 보여 준다 (읽기만 함) */
  async explain(
    rawQuery: string,
  ): Promise<{ q: string; ms: number; plan: string[] }> {
    const q = normalizePostQuery(rawQuery);
    const { sql, params } = this.listQuery(q, null, await this.biReady());
    const started = Date.now();
    const rows = (await this.channels.query(
      `EXPLAIN (ANALYZE, BUFFERS) ${sql}`,
      params,
    )) as Record<string, string>[];
    return {
      q,
      ms: Date.now() - started,
      plan: rows.map((r) => Object.values(r)[0]),
    };
  }

  async search(
    rawQuery: string,
    before?: string | null,
    opts: { log?: boolean } = {},
  ): Promise<PostSearchResult> {
    const q = normalizePostQuery(rawQuery);
    const beforeDate =
      before && !Number.isNaN(Date.parse(before)) ? new Date(before) : null;
    const key = `${q.toLowerCase()}|${beforeDate?.toISOString() ?? ''}`;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

    const started = Date.now();
    const { sql, params } = this.listQuery(q, beforeDate, await this.biReady());
    const rows: RawRow[] = await this.channels.query(sql, params);
    rows.sort(
      (a, b) =>
        new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime(),
    );

    const ids = [...new Set(rows.map((r) => r.channel_id))];
    const chans = ids.length
      ? await this.channels.find({ where: { id: In(ids) } })
      : [];
    const byId = new Map(chans.map((c) => [c.id, c]));
    const items: PostSearchItem[] = [];
    let lastPostedAt: string | null = null;
    for (const r of rows) {
      if (items.length >= PAGE_SIZE) break;
      lastPostedAt = new Date(r.posted_at).toISOString();
      const c = byId.get(r.channel_id);
      if (!c || !r.text) continue;
      if (!describeMemberPageVisibility(c).visible) continue;
      const username = c.username ?? null;
      items.push({
        kind: r.kind,
        channel: {
          id: c.id,
          title: c.title,
          username,
          link: c.link,
          linkType: c.linkType,
          category: c.category,
          avatarUrl: c.avatarUrl ?? null,
          memberCount: c.memberCount ?? null,
          impersonation: Boolean(c.impersonation),
        },
        messageId: Number(r.message_id),
        postedAt: new Date(r.posted_at).toISOString(),
        views: r.views == null ? null : Number(r.views),
        snippet: makeSnippet(r.text, q),
        url: username ? `https://t.me/${username}/${r.message_id}` : c.link,
      });
    }
    const more =
      rows.length > 0 &&
      (items.length >= PAGE_SIZE || rows.length >= FETCH_EACH);
    const value: PostSearchResult = {
      items,
      nextBefore: more ? lastPostedAt : null,
      tookMs: Date.now() - started,
    };
    if (this.cache.size >= CACHE_MAX) this.cache.clear();
    this.cache.set(key, { at: Date.now(), value });
    // 첫 페이지만 기록 (인사이트)
    if (!beforeDate && opts.log !== false)
      void this.logs
        .insert({
          query: q.slice(0, 100),
          resultCount: items.length,
          tookMs: value.tookMs,
          createdAt: new Date(),
        })
        .catch(() => undefined);
    if (value.tookMs > 3000)
      this.logger.warn(`글 검색 느림 ${value.tookMs}ms: "${q}"`);
    return value;
  }

  private countCache = new Map<string, { at: number; value: number }>();

  /** 검색 탭에 보여 줄 글 개수 (최대 1000까지 센다 → 넘으면 999+) */
  async count(rawQuery: string): Promise<number> {
    const q = normalizePostQuery(rawQuery);
    const key = q.toLowerCase();
    const hit = this.countCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const channelFilter = `c.status = 'active' AND (c.is_visible IS NULL OR c.is_visible = true)
         AND c.category <> ALL($2) AND (c.collect_status IS NULL OR c.collect_status <> ALL($3))`;
    const since = shortSince(q);
    const short = since != null;
    const bi = await this.biReady();
    const params: unknown[] = [
      likePattern(q),
      EXCLUDED_CATEGORIES,
      HIDDEN_COLLECT,
    ];
    let biParam = '$1';
    if (short && bi.posts && bi.groups) {
      params[0] = likePattern(doubleChars(q)); // 둘 다 두 글자 색인 → $1 을 바꿔 쓴다
    } else if (short && (bi.posts || bi.groups)) {
      params.push(likePattern(doubleChars(q)));
      biParam = `$${params.length}`;
    }
    let sinceSql = '';
    if (since) {
      params.push(since);
      sinceSql = `AND x.posted_at >= $${params.length}`;
    }
    const rows = (await this.channels.query(
      `SELECT
         (SELECT COUNT(*) FROM (SELECT 1 FROM channel_posts x JOIN channels c ON c.id = x.channel_id
            WHERE ${textExpr('x.search_text', short, bi.posts)} ILIKE ${short && bi.posts ? biParam : '$1'} AND x.deleted_at IS NULL ${sinceSql} AND ${channelFilter} LIMIT ${COUNT_CAP}) a)::int
       + (SELECT COUNT(*) FROM (SELECT 1 FROM group_messages x JOIN channels c ON c.id = x.channel_id
            WHERE ${textExpr('x.text', short, bi.groups)} ILIKE ${short && bi.groups ? biParam : '$1'} ${sinceSql} AND ${channelFilter} LIMIT ${COUNT_CAP}) b)::int AS n`,
      params,
    )) as { n: number }[];
    const value = Math.min(Number(rows[0]?.n ?? 0), COUNT_CAP);
    if (this.countCache.size >= CACHE_MAX) this.countCache.clear();
    this.countCache.set(key, { at: Date.now(), value });
    return value;
  }

  /** 어드민 검색 인사이트: 최근 n일 글 검색 통계 */
  /** 검색 인사이트 초기화 (12/16): 글 검색 기록 전부 삭제 */
  async resetLogs(): Promise<number> {
    const r = await this.logs.createQueryBuilder().delete().execute();
    return r.affected ?? 0;
  }

  async insights(days = 7) {
    const n = Math.min(Math.max(Math.floor(days) || 7, 1), 90);
    const since = new Date(Date.now() - n * 86_400_000);
    const todayStart = new Date(
      new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10) +
        'T00:00:00+09:00',
    );
    const [totals] = (await this.logs.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE created_at >= $2)::int AS today,
              COALESCE(ROUND(AVG(took_ms)), 0)::int AS avg_ms,
              COALESCE(MAX(took_ms), 0)::int AS max_ms,
              COUNT(*) FILTER (WHERE result_count = 0)::int AS zero
         FROM post_search_logs WHERE created_at >= $1`,
      [since, todayStart],
    )) as {
      total: number;
      today: number;
      avg_ms: number;
      max_ms: number;
      zero: number;
    }[];
    const top = (await this.logs.query(
      `SELECT query, COUNT(*)::int AS count, ROUND(AVG(result_count))::int AS avg_results, MAX(created_at) AS last_at
         FROM post_search_logs WHERE created_at >= $1
        GROUP BY query ORDER BY count DESC, last_at DESC LIMIT 30`,
      [since],
    )) as {
      query: string;
      count: number;
      avg_results: number;
      last_at: string;
    }[];
    const zero = (await this.logs.query(
      `SELECT query, COUNT(*)::int AS count, MAX(created_at) AS last_at
         FROM post_search_logs WHERE created_at >= $1 AND result_count = 0
        GROUP BY query ORDER BY count DESC, last_at DESC LIMIT 20`,
      [since],
    )) as { query: string; count: number; last_at: string }[];
    const recent = await this.logs.find({
      order: { createdAt: 'DESC' },
      take: 30,
    });
    const index = await this.indexStatus();
    return {
      days: n,
      index,
      total: totals?.total ?? 0,
      today: totals?.today ?? 0,
      avgMs: totals?.avg_ms ?? 0,
      maxMs: totals?.max_ms ?? 0,
      zero: totals?.zero ?? 0,
      top: top.map((t) => ({
        query: t.query,
        count: t.count,
        avgResults: t.avg_results,
        lastAt: t.last_at,
      })),
      zeroQueries: zero.map((t) => ({
        query: t.query,
        count: t.count,
        lastAt: t.last_at,
      })),
      recent: recent.map((r) => ({
        query: r.query,
        resultCount: r.resultCount,
        tookMs: r.tookMs,
        at: r.createdAt,
      })),
    };
  }

  /** 검색 기록은 90일 보관 */
  @Cron('50 4 * * *', { timeZone: 'Asia/Seoul' })
  async pruneLogs(): Promise<void> {
    await this.logs
      .delete({ createdAt: LessThan(new Date(Date.now() - 90 * 86_400_000)) })
      .catch(() => undefined);
  }
}
