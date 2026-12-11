import { AdminOwnerGuard } from '../auth/admin-owner.guard';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { PROMO_MEDIA_MAX_BYTES } from '../stored-images/stored-images.service';
import { PromoJoinService } from './promo-join.service';
import { PromoService, PromoSettings } from './promo.service';
import { PromoAccount, PROMO_ACCOUNTS } from './promo-telegram.service';

const IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  // 움직이는 홍보 이미지(텔레그램에 GIF처럼 반복 재생)
  'video/mp4',
]);

/** 어드민 · 홍보 자동화 */
/** 화면에서 온 계정 번호(1·2)만 받는다. 그 밖은 "계정 지정 없음" */
function toAccount(v: unknown): PromoAccount | undefined {
  const n = Number(v);
  return PROMO_ACCOUNTS.includes(n as PromoAccount)
    ? (n as PromoAccount)
    : undefined;
}

@Controller('admin/promo')
// 홍보 자동화는 주 관리자(사장님)만 (12/5: 하위 어드민은 보지도 바꾸지도 못하게)
@UseGuards(TelegramAuthGuard, TelegramAdminGuard, AdminOwnerGuard)
export class PromoController {
  constructor(
    private readonly promo: PromoService,
    private readonly joins: PromoJoinService,
  ) {}

  /** 홍보방 자동 가입 상태 */
  @Get('join')
  joinStatus() {
    return this.joins.getStatus();
  }

  @Patch('join')
  joinSettings(
    @Body()
    body: {
      enabled?: boolean;
      daily?: number;
      resume?: boolean;
      account?: number;
    },
  ) {
    return this.joins.updateSettings(body ?? {});
  }

  /** 지금 1곳 가입 (하루 한도·멈춤은 지킨다) */
  @Post('join/now')
  joinNow(@Body() body?: { account?: number }) {
    return this.joins.joinNext(toAccount(body?.account));
  }

  @Get('status')
  status() {
    return this.promo.getStatus();
  }

  @Patch('settings')
  settings(@Body() body: Partial<PromoSettings> & { account?: number }) {
    return this.promo.updateSettings(body ?? {});
  }

  @Get('targets')
  targets() {
    return this.promo.listTargets();
  }

  @Post('targets/sync')
  sync(@Body() body?: { account?: number }) {
    return this.promo.syncTargets(toAccount(body?.account));
  }

  /** 그 방에 우리가 올린 글이 남아 있는지 (읽기만) */
  @Get('targets/:id/my-posts')
  myPosts(@Param('id') id: string) {
    return this.promo.checkMyPosts(id);
  }

  @Patch('targets/:id')
  updateTarget(
    @Param('id') id: string,
    @Body()
    body: {
      enabled?: boolean;
      dailyLimit?: number;
      minGapMinutes?: number;
      textOnly?: boolean;
    },
  ) {
    return this.promo.updateTarget(id, body ?? {});
  }

  @Post('targets/bulk')
  bulk(
    @Body()
    body: {
      ids?: string[] | 'all';
      enabled?: boolean;
      onlyClean?: boolean;
    },
  ) {
    if (typeof body?.enabled !== 'boolean')
      throw new BadRequestException('enabled 가 필요해요.');
    const ids =
      body.ids === 'all'
        ? 'all'
        : Array.isArray(body.ids)
          ? body.ids.slice(0, 1000)
          : [];
    return this.promo.bulkEnable(ids, body.enabled, body.onlyClean !== false);
  }

  @Get('creatives')
  creatives() {
    return this.promo.listCreatives();
  }

  @Post('creatives')
  createCreative(
    @Body()
    body: {
      text: string;
      imageUrl?: string | null;
      enabled?: boolean;
      source?: string;
    },
  ) {
    return this.promo.saveCreative(body ?? { text: '' });
  }

  @Patch('creatives/:id')
  updateCreative(
    @Param('id') id: string,
    @Body() body: { text: string; imageUrl?: string | null; enabled?: boolean },
  ) {
    return this.promo.saveCreative({ ...(body ?? { text: '' }), id });
  }

  @Delete('creatives/:id')
  deleteCreative(@Param('id') id: string) {
    return this.promo.deleteCreative(id);
  }

  @Post('creatives/suggest')
  suggest(@Body() body: { count?: number }) {
    return this.promo.suggestCopies(Number(body?.count) || 5);
  }

  @Post('images')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: PROMO_MEDIA_MAX_BYTES },
      fileFilter: (_req, file, cb) => {
        if (!IMAGE_MIME.has(file.mimetype)) {
          cb(
            new BadRequestException(
              'PNG, JPG, WEBP 이미지나 MP4 움직이는 이미지만 올릴 수 있어요.',
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  upload(@UploadedFile() file?: Express.Multer.File) {
    return this.promo.uploadImage(file);
  }

  @Post('send-now')
  sendNow(@Body() body?: { account?: number }) {
    return this.promo.sendNext('manual', toAccount(body?.account));
  }

  @Get('logs')
  logs(@Query('limit') limit?: string) {
    return this.promo.listLogs(Number(limit) || 50);
  }
}
