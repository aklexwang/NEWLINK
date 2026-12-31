import { Controller, Get, UseGuards } from '@nestjs/common';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { AdminOwnerGuard } from '../auth/admin-owner.guard';
import { RenderStatusService } from './render-status.service';
import { ServerStatusService } from './server-status.service';

@Controller('admin/server-status')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class ServerStatusController {
  constructor(
    private readonly service: ServerStatusService,
    private readonly render: RenderStatusService,
  ) {}

  @Get()
  status() {
    return this.service.status();
  }

  /** Render 요금제·용량·전송량 (12/31) — 주 관리자만 */
  @Get('render')
  @UseGuards(AdminOwnerGuard)
  renderStatus() {
    return this.render.summary();
  }
}
