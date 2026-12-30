import { SearchTermsService } from '../analytics/search-terms.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Put,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { BANNER_UPLOAD_MAX_BYTES } from './ad-banner.logic';
import { AdStatsService } from './ad-stats.service';
import { AdsService, type BannerInput } from './ads.service';
import { RankAdsService, type RankAdInput } from './rank-ads.service';
import { TextAdsService, type TextAdInput } from './text-ads.service';
import { FeedAdsService, type FeedAdInput } from './feed-ads.service';
import {
  AD_INQUIRY_PRODUCTS,
  AdInquiriesService,
} from './ad-inquiries.service';
import { TelegramUserParam } from '../auth/telegram-user.decorator';
import type { TelegramUser } from '../auth/interfaces/telegram-user.interface';

type UploadFile = { buffer?: Buffer; size?: number };

const uploadOptions = {
  storage: memoryStorage(),
  limits: { fileSize: BANNER_UPLOAD_MAX_BYTES + 1, files: 1 },
};

/** 회원 화면 배너 */
@Controller('ads')
export class PublicAdsController {
  constructor(
    private readonly ads: AdsService,
    private readonly stats: AdStatsService,
    private readonly textAds: TextAdsService,
    private readonly feedAds: FeedAdsService,
    private readonly searchTerms: SearchTermsService,
  ) {}

  /** 홈 피드 광고 (피드 글 사이, 12/16) */
  @Get('feed')
  feedList() {
    return this.feedAds.listPublic();
  }

  @Get('feed/:id/image')
  async feedImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { mime, data } = await this.feedAds.image(id);
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(data);
  }

  @Post('feed/:id/click')
  @HttpCode(204)
  async feedClick(@Param('id', ParseUUIDPipe) id: string) {
    await this.feedAds.click(id);
  }

  /** 홈 한 줄 광고 */
  @Get('text')
  textList() {
    return this.textAds.listPublic();
  }

  @Post('text/:id/click')
  @HttpCode(204)
  async textClick(@Param('id', ParseUUIDPipe) id: string) {
    await this.textAds.click(id);
  }

  /** 회원 화면 배너. ?place=category&category=이름 이면 카테고리 화면 광고 */
  @Get('banners')
  async banners(
    @Query('place') place?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
  ) {
    // 검색 결과 배너: 금지어 검색이면 단어 맞춤 광고를 붙이지 않는다 (단어 없는 일반 광고만)
    if (place === 'search' && q && (await this.searchTerms.check(q)).blocked)
      q = undefined;
    return this.ads.listPublic(
      place === 'category'
        ? 'category'
        : place === 'favorites'
          ? 'favorites'
          : place === 'search'
            ? 'search'
            : place === 'stars'
              ? 'stars'
              : 'home',
      typeof category === 'string' ? category.slice(0, 48) : undefined,
      typeof q === 'string' ? q.slice(0, 60) : undefined,
    );
  }

  @Get('banners/:id/image')
  async image(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { mime, data } = await this.ads.image(id);
    res.setHeader('Content-Type', mime);
    // 주소에 ?v=버전 이 붙어 바뀌면 새로 받으므로 오래 캐시해도 된다
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(data);
  }

  /** 영상 배너의 첫 장면 사진 (12/30) — 영상이 안 도는 곳에서 대신 깔아 준다 */
  @Get('banners/:id/poster')
  async poster(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { mime, data } = await this.ads.poster(id);
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(data);
  }

  @Post('banners/:id/click')
  @HttpCode(204)
  async click(@Param('id', ParseUUIDPipe) id: string) {
    await this.ads.click(id);
  }

  /** 순위 광고 클릭 */
  @Post('rank/:id/click')
  @HttpCode(204)
  async rankClick(@Param('id', ParseUUIDPipe) id: string) {
    await this.stats.recordClick('rank', id);
  }

  /** 회원 화면에 보인 광고(배너·순위) 노출 기록 */
  @Post('impressions')
  @HttpCode(204)
  async impressions(@Body() body: { banners?: unknown; rank?: unknown }) {
    await this.stats.recordImpressions(body ?? {});
  }
}

/** 어드민: 광고 하나의 날짜별 성과 */
@Controller('admin/ad-stats')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminAdStatsController {
  constructor(private readonly stats: AdStatsService) {}

  @Get(':kind/:id')
  daily(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.stats.daily(kind === 'rank' ? 'rank' : 'banner', id, 14);
  }
}

/** 어드민 배너 광고 관리 */
@Controller('admin/ad-banners')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminAdBannersController {
  constructor(private readonly ads: AdsService) {}

  @Get()
  list() {
    return this.ads.listAdmin();
  }

  @Post()
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  create(@Body() body: BannerInput, @UploadedFile() file?: UploadFile) {
    return this.ads.create(body, file);
  }

  @Patch(':id')
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: BannerInput,
    @UploadedFile() file?: UploadFile,
  ) {
    return this.ads.update(id, body, file);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.ads.remove(id);
  }

  /** 자리(홈 배너·카테고리 배너)별 총 노출시간·1초당 한 달 단가 */
  @Put('settings/slot')
  slot(
    @Body()
    body: {
      slot?: unknown;
      totalSeconds?: unknown;
      pricePerSecond?: unknown;
    },
  ) {
    return this.ads.setSlotSettings(body ?? {});
  }

  @Put('settings/rotate')
  async rotate(@Body() body: { seconds?: unknown }) {
    return { rotateSeconds: await this.ads.setRotateSeconds(body?.seconds) };
  }
}

/** 어드민 홈 피드 광고 (12/16) */
@Controller('admin/feed-ads')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminFeedAdsController {
  constructor(private readonly feedAds: FeedAdsService) {}

  @Get()
  list() {
    return this.feedAds.listAdmin();
  }

  @Post()
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  create(@Body() body: FeedAdInput, @UploadedFile() file?: UploadFile) {
    return this.feedAds.create(body ?? {}, file);
  }

  @Patch(':id')
  @UseInterceptors(FileInterceptor('image', uploadOptions))
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: FeedAdInput,
    @UploadedFile() file?: UploadFile,
  ) {
    return this.feedAds.update(id, body ?? {}, file);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.feedAds.remove(id);
  }

  /** 몇 개마다 한 칸 (예: 5 → 5·10·15번째) */
  @Put('settings/interval')
  async interval(@Body() body: { interval?: unknown }) {
    return { interval: await this.feedAds.setInterval(body?.interval) };
  }
}

/** 어드민 텔레그램방 순위 광고 (전체 카테고리 / 카테고리별 1~5위) */
@Controller('admin/rank-ads')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminRankAdsController {
  constructor(private readonly rankAds: RankAdsService) {}

  @Get()
  list() {
    return this.rankAds.listAdmin();
  }

  @Post()
  create(@Body() body: RankAdInput) {
    return this.rankAds.create(body ?? {});
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: RankAdInput) {
    return this.rankAds.update(id, body ?? {});
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.rankAds.remove(id);
  }
}

/** 어드민 홈 한 줄 광고 */
@Controller('admin/text-ads')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminTextAdsController {
  constructor(private readonly textAds: TextAdsService) {}

  @Get()
  list() {
    return this.textAds.listAdmin();
  }

  @Post()
  create(@Body() body: TextAdInput) {
    return this.textAds.create(body ?? {});
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: TextAdInput) {
    return this.textAds.update(id, body ?? {});
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.textAds.remove(id);
  }
}

/** 회원 제휴문의 (로그인 필요) */
@Controller('ad-inquiries')
@UseGuards(TelegramAuthGuard)
export class AdInquiriesController {
  constructor(private readonly inquiries: AdInquiriesService) {}

  @Get('products')
  products() {
    return { products: AD_INQUIRY_PRODUCTS };
  }

  @Post()
  create(
    @TelegramUserParam() user: TelegramUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.inquiries.create(user, body ?? {});
  }
}

/** 어드민 제휴문의 목록 */
@Controller('admin/ad-inquiries')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminAdInquiriesController {
  constructor(private readonly inquiries: AdInquiriesService) {}

  @Get()
  list() {
    return this.inquiries.listAdmin();
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { status?: unknown; memo?: unknown },
  ) {
    return this.inquiries.update(id, body ?? {});
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.inquiries.remove(id);
  }
}
