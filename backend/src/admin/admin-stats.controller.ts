import { MtprotoCollectorService } from '../stats/mtproto-collector.service';
import { AdminOwnerGuard } from '../auth/admin-owner.guard';
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
  Optional,
} from '@nestjs/common';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { AdminStatsService } from './admin-stats.service';
import { parseAdminStatsRunMode } from './admin-stats.logic';

@Controller('admin/stats')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminStatsController {
  constructor(
    private readonly adminStats: AdminStatsService,
    @Optional() private readonly mtproto?: MtprotoCollectorService,
  ) {}

  /** 수집 계정이 누구인지(이름·@아이디·번호 끝 4자리·프리미엄) — 주 관리자만 */
  @Get('accounts')
  @UseGuards(AdminOwnerGuard)
  accounts() {
    return this.mtproto?.selfIdentities() ?? [];
  }

  @Get('runs')
  listRuns(@Query('limit') limitRaw?: string) {
    const n = Number(limitRaw);
    const limit = Number.isFinite(n) ? n : 30;
    return this.adminStats.listRuns(limit);
  }

  @Get('ops')
  ops() {
    return this.adminStats.getOps();
  }

  @Post('run')
  @HttpCode(HttpStatus.ACCEPTED)
  startRun(@Query('mode') modeRaw?: string) {
    if (!parseAdminStatsRunMode(modeRaw)) {
      throw new BadRequestException(this.adminStats.lightRejectedMessage());
    }
    return this.adminStats.startLight();
  }
}
