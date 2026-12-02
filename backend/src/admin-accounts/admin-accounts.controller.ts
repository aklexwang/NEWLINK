import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  ForbiddenException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminOwnerGuard } from '../auth/admin-owner.guard';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { AdminAccountsService } from './admin-accounts.service';
import type { AuthenticatedRequest } from '../auth/telegram-auth.guard';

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
    @Body()
    body: {
      isActive?: boolean;
      memo?: string;
      password?: string;
      resetOtp?: boolean;
    },
  ) {
    return this.accounts.update(id, {
      resetOtp: body?.resetOtp === true,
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

/** 하위 어드민 본인: 내 정보·Google OTP 등록 */
@Controller('admin/accounts/me')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminAccountMeController {
  constructor(private readonly accounts: AdminAccountsService) {}

  private subId(req: AuthenticatedRequest): string {
    if (req.adminTier !== 'sub' || !req.adminAccountId)
      throw new ForbiddenException('하위 어드민 계정만 쓰는 메뉴예요');
    return req.adminAccountId;
  }

  @Get()
  async me(@Req() req: AuthenticatedRequest) {
    if (req.adminTier !== 'sub') return { tier: 'owner' };
    const me = await this.accounts.me(this.subId(req));
    return { tier: 'sub', ...me };
  }

  @Post('otp/setup')
  async setup(@Req() req: AuthenticatedRequest) {
    const id = this.subId(req);
    const me = await this.accounts.me(id);
    if (me.otpRegistered)
      throw new ForbiddenException(
        '이미 등록돼 있어요. 바꾸려면 주 관리자에게 OTP 초기화를 부탁하세요',
      );
    return this.accounts.startOtpSetup(id, me.username);
  }

  @Post('otp/confirm')
  confirm(@Req() req: AuthenticatedRequest, @Body() body: { code?: string }) {
    return this.accounts.confirmOtpSetup(
      this.subId(req),
      String(body?.code ?? ''),
    );
  }
}
