import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminOwnerGuard } from '../auth/admin-owner.guard';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { AdminAccountsService } from './admin-accounts.service';

/** [관리자 계정]: 하위 어드민 만들기·끄기·비밀번호 바꾸기·지우기 (주 관리자만) */
@Controller('admin/accounts')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard, AdminOwnerGuard)
export class AdminAccountsController {
  constructor(private readonly accounts: AdminAccountsService) {}

  @Get()
  list() {
    return this.accounts.list();
  }

  @Post()
  create(@Body() body: { username: string; password: string; memo?: string }) {
    return this.accounts.create({
      username: String(body?.username ?? ''),
      password: String(body?.password ?? ''),
      memo: typeof body?.memo === 'string' ? body.memo : undefined,
    });
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: { isActive?: boolean; memo?: string; password?: string },
  ) {
    return this.accounts.update(id, {
      isActive: typeof body?.isActive === 'boolean' ? body.isActive : undefined,
      memo: typeof body?.memo === 'string' ? body.memo : undefined,
      password: typeof body?.password === 'string' ? body.password : undefined,
    });
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.accounts.remove(id);
  }
}
