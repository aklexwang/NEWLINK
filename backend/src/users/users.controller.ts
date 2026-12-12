import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { TelegramUserParam } from '../auth/telegram-user.decorator';
import type { TelegramUser } from '../auth/interfaces/telegram-user.interface';
import { RegisterUserDto } from './dto/user.dto';
import { UsersService } from './users.service';
import { UserPhotoService } from './user-photo.service';

@Controller('users')
@UseGuards(TelegramAuthGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly photos: UserPhotoService,
  ) {}

  /** MY 버튼: 내 텔레그램 프로필 사진 (없거나 비공개면 204) */
  @Get('me/photo')
  async myPhoto(@TelegramUserParam() user: TelegramUser, @Res() res: Response) {
    const photo = await this.photos.get(user.id);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (!photo) {
      res.status(204).end();
      return;
    }
    res.setHeader('Content-Type', photo.mime);
    res.send(photo.data);
  }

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
