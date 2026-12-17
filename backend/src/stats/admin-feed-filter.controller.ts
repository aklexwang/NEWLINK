import { DataSource } from 'typeorm';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { FeedFilterService } from './feed-filter.service';
import type { FeedFilterSettings } from './feed-filter.logic';
import { PublicStatsService } from './public-stats.service';
import { normalizeBumpMinutes } from './feed-bump.logic';
import { LinkPreviewService } from './link-preview.service';
import { PostPreviewService } from './post-preview.service';
import { ProtectedPostService } from './protected-post.service';
import { CreatedOnBackfillService } from './created-on-backfill.service';
import { ChannelMetricsService } from './channel-metrics.service';
import { RecommendDiscoveryService } from './recommend-discovery.service';
import { MtprotoCollectorService } from './mtproto-collector.service';

/** 홈 "최근 활발한 채널" 광고 거르기 설정 */
@Controller('admin/feed-filter')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminFeedFilterController {
  constructor(
    private readonly filter: FeedFilterService,
    private readonly publicStats: PublicStatsService,
    private readonly links: LinkPreviewService,
    private readonly posts: PostPreviewService,
    private readonly protectedPosts: ProtectedPostService,
    private readonly createdOn: CreatedOnBackfillService,
    private readonly metrics: ChannelMetricsService,
    private readonly recommend: RecommendDiscoveryService,
    private readonly mtproto: MtprotoCollectorService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 12/16 복구: 텔레그램이 이상한 페이지를 줘서 "채널·그룹 아님(page:unknown)"으로 숨겨진 방을 되살린다.
   * 다음 수집 때 다시 확인된다.
   */
  @Post('restore-unknown-invalid')
  async restoreUnknownInvalid() {
    const result = await this.publicStats.restoreUnknownInvalid();
    return result;
  }

  /**
   * 진단 (12/17): 수집 계정별로 접근 정보를 가진 방 수. ?slot=2 면 그 계정에만 의지하는 비공개·초대 방 목록.
   * (계정 교체 전에 어떤 방이 영향을 받는지 보려고 — 읽기만)
   */
  @Get('account-usage')
  async accountUsage(@Query('slot') slot?: string) {
    const q = (sql: string, p?: unknown[]) =>
      this.dataSource.query(sql, p) as Promise<unknown[]>;
    const counts = await q(
      `SELECT telegram_access_account AS account, COUNT(*)::int AS rooms,
              SUM(CASE WHEN link LIKE '%/+%' OR link LIKE '%joinchat%' OR username IS NULL THEN 1 ELSE 0 END)::int AS private_rooms
         FROM channels WHERE telegram_access_hash IS NOT NULL GROUP BY telegram_access_account ORDER BY 1`,
    );
    const n = Number(slot);
    const rooms =
      Number.isInteger(n) && n >= 1
        ? await q(
            `SELECT id, title, link, status, feed_picked AS picked FROM channels
              WHERE telegram_access_account = $1 AND telegram_access_hash IS NOT NULL
                AND (link LIKE '%/+%' OR link LIKE '%joinchat%' OR username IS NULL)
              ORDER BY title LIMIT 300`,
            [n - 1],
          )
        : [];
    return { counts, rooms };
  }

  /**
   * 수집 계정을 바꾼 뒤 (12/17 사장님 승인): 그 자리(slot)의 예전 계정 접근 정보만 지운다.
   * 방·글·점수는 그대로, 다음 수집 때 아이디로 다시 찾는다. ?slot=2&confirm=1 (confirm 없으면 개수만)
   */
  @Post('forget-account-access')
  async forgetAccountAccess(
    @Query('slot') slot?: string,
    @Query('confirm') confirm?: string,
  ) {
    const n = Number(slot);
    if (!Number.isInteger(n) || n < 1 || n > 10) return { ok: false, rooms: 0 };
    const [{ rooms }] = (await this.dataSource.query(
      `SELECT COUNT(*)::int AS rooms FROM channels WHERE telegram_access_account = $1`,
      [n - 1],
    )) as Array<{ rooms: number }>;
    if (confirm !== '1') return { ok: true, dryRun: true, rooms };
    await this.dataSource.query(
      `UPDATE channels SET telegram_access_hash = NULL, telegram_access_account = NULL
        WHERE telegram_access_account = $1`,
      [n - 1],
    );
    return { ok: true, dryRun: false, rooms };
  }

  /** 진단 (12/16): 초대 링크 방에 수집 계정마다 회원인지 (?link=t.me/+…) */
  @Get('invite-membership')
  inviteMembership(@Query('link') link?: string) {
    return this.mtproto.inviteMembership(String(link ?? '').slice(0, 300));
  }

  /** 진단 (12/17): 방 사진을 수집 계정으로 읽을 수 있는지 (?link=t.me/아이디). 안 되면 이유 */
  @Get('photo-check')
  async photoCheck(@Query('link') link?: string) {
    const l = String(link ?? '').slice(0, 300);
    const buf = await this.mtproto.channelPhotoByLink(l);
    return {
      ok: Boolean(buf),
      bytes: buf?.length ?? 0,
      miss: buf ? null : this.mtproto.lastPhotoMiss,
    };
  }

  /** 텔레그램 "비슷한 채널 추천"으로 새 방 찾기 현황 (run=1 이면 지금 한 번, 백그라운드) */
  @Get('recommend-discovery')
  recommendStatus(@Query('run') run?: string) {
    const started = run === '1' && !this.recommend.status().running;
    if (started) void this.recommend.run();
    return { started, ...this.recommend.status() };
  }

  /**
   * 전체 점수 계산 현황 (run=1 이면 지금 백그라운드로 한 번 계산). 12/16:
   * 점수 저장이 12/11 부터 실패해 순위가 옛날 점수로 굳어 있던 문제 확인·복구용
   */
  @Get('scores')
  scoresStatus(@Query('run') run?: string) {
    let started = false;
    if (run === '1' && !this.metrics.lastCompute.running) {
      started = true;
      void this.metrics
        .computeToday()
        .then(() => this.publicStats.clearPublicCaches())
        .catch(() => undefined);
    }
    return { started, ...this.metrics.lastCompute };
  }

  /** 개설일 채우기 현황 (run=1 이면 한 번 바로 실행) */
  @Get('created-on')
  async createdOnStatus(@Query('run') run?: string) {
    const result = run === '1' ? await this.createdOn.run() : null;
    return { ...(await this.createdOn.counts()), result };
  }

  /** 콘텐츠 보호 방 중 피드 사진을 회원 계정으로 읽어도 되는 방 (운영자 허락 받은 방만) */
  @Get('protected-rooms')
  async protectedRooms() {
    return { rooms: await this.protectedPosts.rooms() };
  }

  @Put('protected-rooms')
  async setProtectedRooms(@Body() body: { rooms?: unknown }) {
    const list = Array.isArray(body?.rooms)
      ? body.rooms.filter((v): v is string => typeof v === 'string')
      : [];
    return { rooms: await this.protectedPosts.setRooms(list) };
  }

  /** 진단: 기사 링크 미리보기(url=) 또는 글 하나(post=채널/번호) */
  @Get('link-preview-test')
  async linkPreviewTest(
    @Query('url') url?: string,
    @Query('post') post?: string,
  ) {
    const m =
      typeof post === 'string'
        ? /^@?([A-Za-z0-9_]{3,64})\/(\d{1,9})$/.exec(post)
        : null;
    if (m) return this.posts.diagnose(m[1], Number(m[2]));
    if (typeof url === 'string' && /^https?:\/\//.test(url))
      return this.links.diagnose(url.slice(0, 2000));
    return { error: 'url= 또는 post=채널/번호' };
  }

  @Get()
  get() {
    return this.filter.get();
  }

  @Put()
  async set(@Body() body: Partial<FeedFilterSettings>) {
    const saved = await this.filter.set({
      excludeCategories: Array.isArray(body?.excludeCategories)
        ? body.excludeCategories
        : undefined,
      adWords: Array.isArray(body?.adWords) ? body.adWords : undefined,
      minHits: typeof body?.minHits === 'number' ? body.minHits : undefined,
      blockWords: Array.isArray(body?.blockWords) ? body.blockWords : undefined,
    });
    // 홈 피드에 바로 반영
    this.publicStats.clearPublicCaches();
    return saved;
  }

  /** 홈 피드 방 고르기: 검색·카테고리로 찾기 (picked=1 이면 고른 방만) */
  @Get('rooms')
  rooms(
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('picked') picked?: string,
    @Query('limit') limit?: string,
  ) {
    return this.publicStats.adminFeedRooms({
      q: typeof q === 'string' ? q.slice(0, 100) : undefined,
      category:
        typeof category === 'string' && category
          ? category.slice(0, 60)
          : undefined,
      pickedOnly: picked === '1' || picked === 'true',
      limit: Number(limit) || undefined,
    });
  }

  /** 홈 피드에 넣기/빼기 */
  @Put('rooms/:id')
  setPicked(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { picked?: unknown },
  ) {
    return this.publicStats.setFeedPicked(id, body?.picked === true);
  }

  /** 고른 방 다시 올리기: minutes (0·빈 값이면 끔) */
  @Put('rooms/:id/bump')
  setBump(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { minutes?: unknown },
  ) {
    return this.publicStats.setFeedBump(
      id,
      normalizeBumpMinutes(body?.minutes),
    );
  }
}
