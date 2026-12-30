import { NoticeChannelService } from '../users/notice-channel.service';
import { setWatched, watchedLog, watchedIds } from '../security/request-watch';
import {
  Body,
  Put,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import type { AuthenticatedRequest } from '../auth/telegram-auth.guard';
import { AdminOwnerGuard } from '../auth/admin-owner.guard';
import { ChannelsService } from '../channels/channels.service';
import { emptyUserPayoutTotals } from '../payments/payout-format.logic';
import { RewardPayoutService } from '../payments/reward-payout.service';
import { telegramIdKey } from '../common/telegram-id';
import { UsersService } from '../users/users.service';
import { UserPhotoService } from '../users/user-photo.service';
import { AdStatsService } from '../ads/ad-stats.service';
import { MemberActivityService } from '../member-activity/member-activity.service';
import { VisitorService } from '../member-activity/visitor.service';
import { GeoIpService } from '../member-activity/geoip.service';

class SetUserBlockedDto {
  @IsBoolean()
  isBlocked: boolean;
}

class SetUserAdvertiserDto {
  @IsBoolean()
  isAdvertiser: boolean;
}

/** 하위 어드민에게는 IP 기록을 감춘다 */
function hideIpForSub<T extends { items: Record<string, unknown>[] }>(
  data: T,
  tier?: string,
): T {
  if (tier !== 'sub') return data;
  return {
    ...data,
    items: data.items.map((v) => ({
      ...v,
      lastIp: null,
      lastCountry: null,
      ipCount: 0,
      sameIpAccounts: 0,
    })),
  };
}

@Controller('admin/users')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminUsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly channelsService: ChannelsService,
    private readonly rewards: RewardPayoutService,
    private readonly adStats: AdStatsService,
    @Optional() private readonly memberActivity?: MemberActivityService,
    @Optional() private readonly visitors?: VisitorService,
    @Optional() private readonly geo?: GeoIpService,
    @Optional() private readonly photos?: UserPhotoService,
    @Optional() private readonly noticeChannel?: NoticeChannelService,
  ) {}

  /** 진단 (12/17): 공지 채널 입장 확인이 되는지 (?telegramId=). 봇이 채널 관리자여야 'joined/not_joined' 로 나옴 */
  @Get('notice-channel-check')
  async noticeChannelCheck(@Query('telegramId') telegramId?: string) {
    if (!this.noticeChannel || !telegramId) return { result: null };
    const result = await this.noticeChannel.check(telegramId);
    return { result, lastUnknown: this.noticeChannel.lastUnknown };
  }

  /** 회원 프로필 사진을 봇이 읽을 수 있는지 확인 (MY 버튼 사진) */
  /** 수상한 방문자 요청 기록 보기 (12/16) */
  @Get('visitors/:telegramId/requests')
  watchedRequests(@Param('telegramId') telegramId: string) {
    const id = Number(telegramId);
    return { watching: watchedIds.has(id), items: watchedLog(id) };
  }

  /** 방문자 차단/해제 (비회원도). body: { blocked: boolean } */
  @Put('visitors/:telegramId/block')
  async blockVisitor(
    @Param('telegramId') telegramId: string,
    @Body() body: { blocked?: boolean },
  ) {
    if (!this.visitors) return { ok: false };
    const ok = await this.visitors.setBlocked(
      Number(telegramId),
      body?.blocked !== false,
    );
    return { ok, blocked: body?.blocked !== false };
  }

  /** 요청 기록 켜기/끄기 */
  @Put('visitors/:telegramId/watch')
  watch(
    @Param('telegramId') telegramId: string,
    @Body() body: { on?: boolean },
  ) {
    return { ids: setWatched(Number(telegramId), body?.on !== false) };
  }

  @Get(':telegramId/photo-check')
  photoCheck(@Param('telegramId', ParseIntPipe) telegramId: number) {
    return (
      this.photos?.diagnose(telegramId) ?? { ok: false, reason: 'no_service' }
    );
  }

  /** 미니앱 방문자(비회원 포함) 최근 순 — 텔레그램 ID·이름·@아이디·방문 날 수 */
  /** 한 사람의 접속 IP 기록 (바뀐 IP 전부, 90일 보관) */
  @Get('visitors/:telegramId/ips')
  @UseGuards(AdminOwnerGuard)
  visitorIps(@Param('telegramId', ParseIntPipe) telegramId: number) {
    if (!this.visitors) return [];
    return this.visitors.ipHistory(telegramId);
  }

  /** 오늘 방문자 요약을 알림 봇으로 지금 다시 보내기 (밤 11시 요약이 빠졌을 때, 주 관리자만) */
  @Post('visitors/daily-summary')
  @UseGuards(AdminOwnerGuard)
  async resendDailySummary(@Query('day') day?: string) {
    if (!this.visitors) return { ok: false };
    await this.visitors.dailySummary(
      day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined,
    );
    return { ok: true };
  }

  /** IP 위치 DB 상태 (MaxMind 연결 확인) */
  @Get('geoip/status')
  @UseGuards(AdminOwnerGuard)
  geoStatus() {
    return this.geo?.status() ?? { configured: false, loaded: false };
  }

  /** 날짜별 방문자·신규 방문자·가입 (최근 n일) */
  @Get('visitors/daily')
  visitorsDaily(@Query('days') days?: string) {
    if (!this.visitors) return [];
    return this.visitors.dailyStats(Number(days) || 30);
  }

  /** 금일 접속자 (주 관리자만): 오늘 미니앱을 연 사람 전부, IP 포함 */
  /** 방문 체크에서 뺀 관리자 목록 */
  @Get('visitors/excluded')
  @UseGuards(AdminOwnerGuard)
  visitorsExcluded() {
    return { items: this.visitors?.excludedList() ?? [] };
  }

  /** 이 사람을 방문 체크에서 빼기(on=true) / 다시 넣기(on=false) */
  @Post('visitors/:telegramId/exclude')
  @UseGuards(AdminOwnerGuard)
  async excludeVisitor(
    @Param('telegramId', ParseIntPipe) telegramId: number,
    @Body() body: { on?: boolean },
  ) {
    if (!this.visitors) return { items: [] };
    return {
      items: await this.visitors.setExcluded(telegramId, body?.on !== false),
    };
  }

  /** 날짜별 검색: 그날 방문한 사람 + 그날 가입한 회원 (주 관리자만) */
  @Get('visitors/by-day')
  @UseGuards(AdminOwnerGuard)
  async visitorsByDay(@Query('day') day?: string) {
    if (!this.visitors) return { day, visitorCount: 0, items: [], signups: [] };
    return this.visitors.byDay(String(day ?? ''));
  }

  /** 금일 접속자 (12/21 사장님: 하위 관리자도 봄 — 단 IP 는 가린다) */
  @Get('visitors/today')
  async visitorsToday(@Req() req: AuthenticatedRequest) {
    if (!this.visitors) return { total: 0, last7d: 0, today: 0, items: [] };
    return hideIpForSub(
      await this.visitors.list(5000, { todayOnly: true }),
      req.adminTier,
    );
  }

  @Get('visitors')
  async visitorList(@Req() req: AuthenticatedRequest) {
    if (!this.visitors) return { total: 0, last7d: 0, today: 0, items: [] };
    return hideIpForSub(await this.visitors.list(300), req.adminTier);
  }

  /** 회원 오른쪽 패널: 성향·검색 키워드·이동한 방 (최근 90일) */
  @Get(':telegramId/activity')
  activity(@Param('telegramId', ParseIntPipe) telegramId: number) {
    if (!this.memberActivity) return { profile: null, recent: [] };
    return this.memberActivity.profile(telegramId);
  }

  /** [AI 요약] 버튼 (AI 하루 한도 사용) */
  @Post(':telegramId/activity/ai-summary')
  aiSummary(@Param('telegramId', ParseIntPipe) telegramId: number) {
    if (!this.memberActivity)
      return { summary: null, reason: '기능이 꺼져 있어요.' };
    return this.memberActivity.aiSummary(telegramId);
  }

  @Get()
  async findAll() {
    const [users, submissionCounts, payoutTotals, adSummaries, overuse] =
      await Promise.all([
        this.usersService.findAll(),
        this.channelsService.getSubmissionCountsByUser(),
        this.rewards.paidTotalsByTelegramId(),
        this.adStats.advertiserSummaries(),
        this.memberActivity?.overuseSummary(7).catch(() => ({})) ?? {},
      ]);

    const visits: Record<
      string,
      { visitCount: number; visitDays: number; lastSeenAt: Date }
    > =
      (await this.visitors
        ?.statsFor(users.map((u) => Number(u.telegramId)))
        .catch(() => ({}))) ?? {};
    return users.map((user) => {
      const totals =
        payoutTotals[telegramIdKey(user.telegramId)] ?? emptyUserPayoutTotals();
      return {
        telegramId: user.telegramId,
        firstName: user.firstName,
        username: user.username,
        tonWalletAddress: user.tonWalletAddress,
        walletKind: user.walletKind,
        isRegistered: user.isRegistered,
        isBlocked: user.isBlocked,
        /** 최근 7일 채널 상세 하루 상한(100) 초과 기록 */
        detailOveruse:
          (overuse as Record<string, { count: number; lastAt: string }>)[
            String(user.telegramId)
          ] ?? null,
        isAdvertiser: Boolean(user.isAdvertiser),
        /** 가입할 때 공지 채널(@telelink119) 입장 확인 시각 (12/17) */
        noticeChannelJoinedAt: user.noticeChannelJoinedAt ?? null,
        adSummary: adSummaries[String(user.telegramId)] ?? {
          ads: 0,
          live: 0,
          paidUsdt: 0,
        },
        submissionCount: submissionCounts[user.telegramId] ?? 0,
        /** 텔레링크 방문 횟수·방문한 날 수·마지막 방문 */
        visitCount: visits[String(user.telegramId)]?.visitCount ?? 0,
        visitDays: visits[String(user.telegramId)]?.visitDays ?? 0,
        lastVisitAt: visits[String(user.telegramId)]?.lastSeenAt ?? null,
        payoutCount: totals.payoutCount,
        payoutTon: totals.payoutTon,
        payoutUsdt: totals.payoutUsdt,
        payoutStars: totals.payoutStars,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      };
    });
  }

  @Patch(':telegramId/block')
  async setBlocked(
    @Param('telegramId', ParseIntPipe) telegramId: number,
    @Body() dto: SetUserBlockedDto,
  ) {
    return this.usersService.setBlocked(telegramId, dto.isBlocked);
  }

  /** 일반회원 ↔ 광고회원 */
  @Patch(':telegramId/advertiser')
  async setAdvertiser(
    @Param('telegramId', ParseIntPipe) telegramId: number,
    @Body() dto: SetUserAdvertiserDto,
  ) {
    return this.usersService.setAdvertiser(telegramId, dto.isAdvertiser);
  }

  @Delete(':telegramId')
  async remove(@Param('telegramId', ParseIntPipe) telegramId: number) {
    await this.channelsService.clearSubmitter(telegramId);
    // 회원을 지우면 활동 기록(성향 데이터)도 같이 지운다
    await this.memberActivity?.deleteForUser(telegramId);
    return this.usersService.deleteByTelegramId(telegramId);
  }
}
