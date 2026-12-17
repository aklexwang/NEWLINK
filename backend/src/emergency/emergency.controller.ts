import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ChannelPostService } from './channel-post.service';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { TelegramUserParam } from '../auth/telegram-user.decorator';
import type { TelegramUser } from '../auth/interfaces/telegram-user.interface';
import { EmergencyService } from './emergency.service';

/** 비상 공지: 텔레그램 미니앱으로 들어온 사람 누구나 (회원 아니어도) */
@Controller('emergency-notice')
@UseGuards(TelegramAuthGuard)
export class EmergencyController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get()
  mine(@TelegramUserParam() user: TelegramUser) {
    return this.emergency.forUser(user.id);
  }

  @Post('ack')
  ack(
    @TelegramUserParam() user: TelegramUser,
    @Body() body: { version?: number },
  ) {
    return this.emergency.ack(user.id, Number(body?.version));
  }
}

@Controller('admin/emergency-notice')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminEmergencyController {
  constructor(private readonly emergency: EmergencyService) {}

  @Get()
  view() {
    return this.emergency.adminView();
  }

  @Put()
  save(
    @Body()
    body: {
      on?: boolean;
      title?: string;
      body?: string;
      link?: string;
      button?: string;
      reshow?: boolean;
    },
  ) {
    return this.emergency.save(body ?? {});
  }
}

/** 공지 채널(@telelink119)에 사진·글·버튼 올리기 (12/17) — 글쓰기 전용 봇으로만 */
@Controller('admin/notice-channel')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminNoticeChannelController {
  constructor(private readonly posts: ChannelPostService) {}

  @Get('status')
  status() {
    return this.posts.status();
  }

  @Post('post')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 + 1, files: 1 },
    }),
  )
  post(
    @Body() body: { text?: string; buttons?: string; pin?: string },
    @UploadedFile()
    file?: { buffer?: Buffer; mimetype?: string; size?: number },
  ) {
    let buttons: Array<{ text: string; url: string }> = [];
    try {
      buttons = body?.buttons
        ? (JSON.parse(body.buttons) as typeof buttons)
        : [];
    } catch {
      throw new BadRequestException('버튼 정보가 올바르지 않아요.');
    }
    const mime = file?.mimetype ?? '';
    if (file?.buffer && !/^image\/(jpeg|png|webp)$/.test(mime))
      throw new BadRequestException('사진은 JPG·PNG·WebP 만 올릴 수 있어요.');
    if (file?.size && file.size > 10 * 1024 * 1024)
      throw new BadRequestException('사진은 10MB 까지예요.');
    return this.posts.post({
      text: String(body?.text ?? ''),
      buttons,
      pin: body?.pin === '1',
      photo: file?.buffer ? { buffer: file.buffer, mimetype: mime } : null,
    });
  }
}
