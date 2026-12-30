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
import { DeadRoomCleanupService } from '../stats/dead-room-cleanup.service';
import { parseAdminStatsRunMode } from './admin-stats.logic';

@Controller('admin/stats')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminStatsController {
  constructor(
    private readonly adminStats: AdminStatsService,
    @Optional() private readonly mtproto?: MtprotoCollectorService,
    @Optional() private readonly deadRooms?: DeadRoomCleanupService,
  ) {}

  /** 들어갈 수 없는 방(초대 만료·주소 사라짐) 지우기 — 주 관리자만. dryRun=1 이면 개수만 */
  @Post('purge-dead-rooms')
  @UseGuards(AdminOwnerGuard)
  purgeDeadRooms(
    @Query('dryRun') dryRun?: string,
    @Query('reasons') reasons?: string,
  ) {
    if (!this.deadRooms) return { deleted: 0 };
    const list = (reasons ?? '')
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    return this.deadRooms.purge({
      manual: true,
      dryRun: dryRun === '1',
      reasons: list.length ? list : undefined,
    });
  }

  /** 지운 방 기록 (최근 3000건) — 주 관리자만 */
  @Get('deleted-rooms')
  @UseGuards(AdminOwnerGuard)
  async deletedRooms() {
    return { items: (await this.deadRooms?.deletedLog()) ?? [] };
  }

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
