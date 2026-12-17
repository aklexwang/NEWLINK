import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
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
