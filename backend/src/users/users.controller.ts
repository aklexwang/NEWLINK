import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { TelegramUserParam } from '../auth/telegram-user.decorator';
import type { TelegramUser } from '../auth/interfaces/telegram-user.interface';
import { RegisterUserDto } from './dto/user.dto';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(TelegramAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(@TelegramUserParam() user: TelegramUser) {
    return this.usersService
      .getMe(user)
      .then((record) => this.usersService.toPublicUser(record));
  }

  /** 홈 피드 필터 (로그인 회원) */
  @Get('me/feed-prefs')
  feedPrefs(@TelegramUserParam() user: TelegramUser) {
    return this.usersService.getFeedPrefs(user);
  }

  @Put('me/feed-prefs')
  saveFeedPrefs(
    @TelegramUserParam() user: TelegramUser,
    @Body() body: unknown,
  ) {
    return this.usersService.saveFeedPrefs(user, body);
  }

  @Post('register')
  register(
    @TelegramUserParam() user: TelegramUser,
    @Body() dto: RegisterUserDto,
  ) {
    return this.usersService
      .register(user, dto)
      .then((record) => this.usersService.toPublicUser(record));
  }
}
