import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AlertBotService } from '../alert-bot/alert-bot.service';
import { Repository } from 'typeorm';
import { TelegramUser } from '../auth/interfaces/telegram-user.interface';
import { telegramIdKey } from '../common/telegram-id';
import { classifyWalletKind } from '../payments/wallet-kind.logic';
import { RegisterUserDto } from './dto/user.dto';
import {
  NOTICE_CHANNEL_LINK,
  NOTICE_CHANNEL_USERNAME,
  NoticeChannelService,
} from './notice-channel.service';
import { User } from './user.entity';
import {
  type FeedPrefs,
  normalizeFeedPrefs,
  parseFeedPrefs,
} from './feed-prefs.logic';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @Optional() private readonly alert?: AlertBotService,
    @Optional() private readonly noticeChannel?: NoticeChannelService,
  ) {}

  /**
   * 새로 가입하는 사람: 비상 공지 채널에 들어와 있어야 한다 (12/17 사장님).
   * 확인이 안 되면(봇이 관리자 아님·봇 고장) 사장님 결정대로 그냥 가입시킨다. 반환: 입장 확인 시각 또는 null
   */
  private async assertJoinedNoticeChannel(
    telegramId: number | string,
  ): Promise<Date | null> {
    if (!this.noticeChannel) return null;
    const result = await this.noticeChannel.check(telegramId);
    if (result === 'joined') return new Date();
    if (result === 'unknown') return null;
    throw new ForbiddenException({
      statusCode: 403,
      code: 'channel_join_required',
      message: `텔레링크 공지 채널(@${NOTICE_CHANNEL_USERNAME})에 먼저 들어와 주세요.`,
      link: NOTICE_CHANNEL_LINK,
    });
  }

  toPublicUser(user: User) {
    return {
      telegramId: user.telegramId,
      firstName: user.firstName,
      username: user.username,
      tonWalletAddress: user.tonWalletAddress,
      walletKind: user.walletKind,
      isRegistered: user.isRegistered,
      isBlocked: user.isBlocked,
      createdAt: user.createdAt?.toISOString?.() ?? user.createdAt,
      updatedAt: user.updatedAt?.toISOString?.() ?? user.updatedAt,
    };
  }

  assertNotBlocked(user: User | null | undefined) {
    if (user?.isBlocked) {
      throw new ForbiddenException(
        '차단된 회원입니다. 관리자에게 문의해 주세요.',
      );
    }
  }

  async loginOrRegisterWithTelegram(telegramUser: TelegramUser): Promise<{
    user: User;
    isNewUser: boolean;
  }> {
    const existing = await this.findByTelegramId(telegramUser.id);

    if (existing) {
      this.assertNotBlocked(existing);
      existing.firstName = telegramUser.first_name ?? existing.firstName;
      existing.username = telegramUser.username ?? existing.username;
      return {
        user: await this.userRepository.save(existing),
        isNewUser: false,
      };
    }

    const joinedAt = await this.assertJoinedNoticeChannel(telegramUser.id);
    const created = this.userRepository.create({
      telegramId: telegramUser.id,
      firstName: telegramUser.first_name ?? null,
      username: telegramUser.username ?? null,
      isRegistered: false,
      isBlocked: false,
      noticeChannelJoinedAt: joinedAt,
    });

    const saved = await this.userRepository.save(created);
    this.alert?.noteSignup({
      id: Number(telegramUser.id),
      firstName: telegramUser.first_name ?? null,
      username: telegramUser.username ?? null,
    });
    return {
      user: saved,
      isNewUser: true,
    };
  }

  async syncFromTelegram(telegramUser: TelegramUser): Promise<User> {
    let user = await this.findByTelegramId(telegramUser.id);

    if (!user) {
      const joinedAt = await this.assertJoinedNoticeChannel(telegramUser.id);
      user = this.userRepository.create({
        telegramId: telegramUser.id,
        firstName: telegramUser.first_name ?? null,
        username: telegramUser.username ?? null,
        isRegistered: false,
        isBlocked: false,
        noticeChannelJoinedAt: joinedAt,
      });
      this.alert?.noteSignup({
        id: Number(telegramUser.id),
        firstName: telegramUser.first_name ?? null,
        username: telegramUser.username ?? null,
      });
    } else {
      user.firstName = telegramUser.first_name ?? user.firstName;
      user.username = telegramUser.username ?? user.username;
    }

    return this.userRepository.save(user);
  }

  async findByTelegramId(
    telegramId: number | string | null,
  ): Promise<User | null> {
    const key = telegramIdKey(telegramId);
    if (!key) return null;
    return this.userRepository
      .createQueryBuilder('user')
      .where('CAST(user.telegram_id AS TEXT) = :id', { id: key })
      .getOne();
  }

  async assertActiveByTelegramId(telegramId: number) {
    const user = await this.findByTelegramId(telegramId);
    this.assertNotBlocked(user);
  }

  /** 홈 피드 필터: 가입한 회원만 저장된다 (비회원은 기본값) */
  async getFeedPrefs(telegramUser: TelegramUser): Promise<FeedPrefs> {
    const user = await this.findByTelegramId(telegramUser.id);
    return parseFeedPrefs(user?.feedPrefs);
  }

  async saveFeedPrefs(
    telegramUser: TelegramUser,
    body: unknown,
  ): Promise<FeedPrefs> {
    const user = await this.findByTelegramId(telegramUser.id);
    if (!user) throw new ForbiddenException('로그인한 회원만 쓸 수 있어요.');
    this.assertNotBlocked(user);
    const prefs = normalizeFeedPrefs(body);
    await this.userRepository.update(
      { telegramId: user.telegramId },
      { feedPrefs: JSON.stringify(prefs) },
    );
    return prefs;
  }

  async getMe(telegramUser: TelegramUser): Promise<User> {
    const user = await this.syncFromTelegram(telegramUser);
    this.assertNotBlocked(user);
    return user;
  }

  async register(
    telegramUser: TelegramUser,
    dto: RegisterUserDto,
  ): Promise<User> {
    const user = await this.syncFromTelegram(telegramUser);
    this.assertNotBlocked(user);
    user.tonWalletAddress = dto.tonWalletAddress.trim();
    user.walletKind = classifyWalletKind(user.tonWalletAddress);
    user.isRegistered = true;
    return this.userRepository.save(user);
  }

  async findByTelegramIds(ids: Array<number | string>): Promise<User[]> {
    const keys = [
      ...new Set(ids.map((id) => telegramIdKey(id)).filter(Boolean)),
    ];
    if (keys.length === 0) return [];
    return this.userRepository
      .createQueryBuilder('user')
      .where('CAST(user.telegram_id AS TEXT) IN (:...ids)', { ids: keys })
      .getMany();
  }

  async getReporterOrNull(telegramId: number | string | null) {
    if (!telegramIdKey(telegramId)) return null;
    const user = await this.findByTelegramId(telegramId);
    if (!user) {
      return {
        telegramId,
        username: null,
        firstName: null,
        tonWalletAddress: null,
        walletKind: null,
        isRegistered: false,
      };
    }
    return {
      telegramId: user.telegramId,
      username: user.username,
      firstName: user.firstName,
      tonWalletAddress: user.tonWalletAddress,
      walletKind: user.walletKind,
      isRegistered: user.isRegistered,
    };
  }

  async requireRegistered(telegramUser: TelegramUser): Promise<User> {
    const user = await this.getMe(telegramUser);
    if (!user.isRegistered || !user.tonWalletAddress) {
      throw new BadRequestException(
        'Registration with TON wallet is required.',
      );
    }
    return user;
  }

  findAll() {
    return this.userRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  async setAdvertiser(
    telegramId: number,
    isAdvertiser: boolean,
  ): Promise<{ ok: true; telegramId: number; isAdvertiser: boolean }> {
    const user = await this.findByTelegramId(telegramId);
    if (!user) {
      throw new NotFoundException('회원을 찾을 수 없습니다.');
    }
    user.isAdvertiser = isAdvertiser;
    await this.userRepository.save(user);
    return { ok: true, telegramId, isAdvertiser };
  }

  async setBlocked(
    telegramId: number,
    isBlocked: boolean,
  ): Promise<{ ok: true; telegramId: number; isBlocked: boolean }> {
    const user = await this.findByTelegramId(telegramId);
    if (!user) {
      throw new NotFoundException('회원을 찾을 수 없습니다.');
    }
    user.isBlocked = isBlocked;
    await this.userRepository.save(user);
    return { ok: true, telegramId, isBlocked };
  }

  async deleteByTelegramId(
    telegramId: number,
  ): Promise<{ ok: true; telegramId: number }> {
    const user = await this.findByTelegramId(telegramId);
    if (!user) {
      throw new NotFoundException('회원을 찾을 수 없습니다.');
    }
    await this.userRepository.remove(user);
    return { ok: true, telegramId };
  }
}
