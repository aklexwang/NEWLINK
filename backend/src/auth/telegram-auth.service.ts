import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import {
  TelegramInitData,
  TelegramUser,
} from './interfaces/telegram-user.interface';
import { TelegramLoginWidgetDto } from './dto/telegram-login-widget.dto';

@Injectable()
export class TelegramAuthService {
  private readonly botToken: string;
  /**
   * 미니앱을 열 수 있는 봇들의 토큰 (12/23).
   * 본 봇이 막혔을 때 쓸 비상용 봇으로 열어도 회원이 그대로 쓸 수 있게 한다.
   * 서명 확인에만 쓰고, 이 봇으로 메시지를 보내지는 않는다.
   */
  private readonly miniAppTokens: string[];
  private readonly maxAuthAgeSeconds = 86400;

  constructor(private readonly configService: ConfigService) {
    this.botToken = (
      this.configService.getOrThrow<string>('TELEGRAM_BOT_TOKEN') ?? ''
    ).trim();
    const extra = (this.configService.get<string>('BACKUP_BOT_TOKEN') ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t !== this.botToken);
    this.miniAppTokens = [this.botToken, ...extra];
  }

  private buildDataCheckString(
    params: URLSearchParams,
    excludeKeys: string[],
  ): string {
    return [...params.entries()]
      .filter(([key]) => !excludeKeys.includes(key))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');
  }

  private calcInitDataHash(dataCheckString: string, botToken: string): string {
    const secretKey = createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();
    return createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');
  }

  /** 타이밍 공격 방지를 위해 길이가 다르면 바로 false */
  private hashesEqual(expected: string, received: string): boolean {
    const a = Buffer.from(expected);
    const b = Buffer.from(received);
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }

  validateInitData(initData: string): TelegramInitData {
    if (!initData) {
      throw new UnauthorizedException('initData가 필요합니다.');
    }

    const params = new URLSearchParams(initData);
    const hash = params.get('hash');

    if (!hash) {
      throw new UnauthorizedException('initData hash가 없습니다.');
    }

    // 1) 공식: hash만 제외  2) 일부 클라이언트: signature도 제외
    const candidates = [
      this.buildDataCheckString(params, ['hash']),
      this.buildDataCheckString(params, ['hash', 'signature']),
    ];

    // 본 봇 + 비상용 봇 중 하나라도 맞으면 통과
    const matched = this.miniAppTokens.some((token) =>
      candidates.some((checkString) =>
        this.hashesEqual(this.calcInitDataHash(checkString, token), hash),
      ),
    );

    if (!matched) {
      // 밖으로 나가는 오류에는 서버 설정(봇 ID·환경 파일 이름)을 담지 않는다
      throw new UnauthorizedException('initData 무결성 검증에 실패했습니다.');
    }

    const authDate = Number(params.get('auth_date'));
    const now = Math.floor(Date.now() / 1000);

    if (!authDate || now - authDate > this.maxAuthAgeSeconds) {
      throw new UnauthorizedException('initData가 만료되었습니다.');
    }

    const userRaw = params.get('user');
    if (!userRaw) {
      throw new UnauthorizedException('사용자 정보가 없습니다.');
    }

    let user: TelegramUser;
    try {
      user = JSON.parse(userRaw) as TelegramUser;
    } catch {
      throw new UnauthorizedException('사용자 정보 파싱에 실패했습니다.');
    }

    return {
      user,
      auth_date: authDate,
      hash,
      query_id: params.get('query_id') ?? undefined,
      chat_instance: params.get('chat_instance') ?? undefined,
      chat_type: params.get('chat_type') ?? undefined,
      start_param: params.get('start_param') ?? undefined,
    };
  }

  /**
   * Telegram Login Widget 검증
   * @see https://core.telegram.org/widgets/login#checking-authorization
   */
  validateLoginWidget(payload: TelegramLoginWidgetDto): TelegramUser {
    const { hash, ...rest } = payload;
    if (!hash) {
      throw new UnauthorizedException('로그인 hash가 없습니다.');
    }

    const dataCheckString = Object.entries(rest)
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      )
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    const secretKey = createHash('sha256').update(this.botToken).digest();
    const calculatedHash = createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    if (!this.hashesEqual(calculatedHash, hash)) {
      throw new UnauthorizedException('Telegram 로그인 검증에 실패했습니다.');
    }

    const now = Math.floor(Date.now() / 1000);
    if (
      !payload.auth_date ||
      now - payload.auth_date > this.maxAuthAgeSeconds
    ) {
      throw new UnauthorizedException('Telegram 로그인이 만료되었습니다.');
    }

    return {
      id: payload.id,
      first_name: payload.first_name,
      last_name: payload.last_name,
      username: payload.username,
      photo_url: payload.photo_url,
    };
  }

  /** BotFather Web Login Client ID (보통 봇 숫자 ID) */
  getLoginClientId(): number {
    const fromEnv = this.configService
      .get<string>('TELEGRAM_CLIENT_ID')
      ?.trim();
    if (fromEnv && /^\d+$/.test(fromEnv)) {
      return Number(fromEnv);
    }
    const botId = this.botToken.split(':')[0];
    if (!botId || !/^\d+$/.test(botId)) {
      throw new UnauthorizedException(
        'TELEGRAM_BOT_TOKEN에서 Client ID를 읽을 수 없습니다.',
      );
    }
    return Number(botId);
  }

  /**
   * 신규 Telegram Login (OIDC) id_token 검증
   * @see https://core.telegram.org/widgets/login
   */
  async validateOidcIdToken(idToken: string): Promise<TelegramUser> {
    if (!idToken) {
      throw new UnauthorizedException('id_token이 필요합니다.');
    }

    const clientId = this.getLoginClientId();
    const JWKS = createRemoteJWKSet(
      new URL('https://oauth.telegram.org/.well-known/jwks.json'),
    );

    let payload: JWTPayload;
    try {
      const verified = await jwtVerify(idToken, JWKS, {
        issuer: 'https://oauth.telegram.org',
        audience: String(clientId),
      });
      payload = verified.payload;
    } catch {
      throw new UnauthorizedException('Telegram id_token 검증에 실패했습니다.');
    }

    const id = Number(payload.id ?? payload.sub);
    if (!Number.isFinite(id) || id <= 0) {
      throw new UnauthorizedException('Telegram 사용자 ID가 없습니다.');
    }

    const givenName =
      typeof payload.given_name === 'string'
        ? payload.given_name
        : typeof payload.name === 'string'
          ? payload.name.split(' ')[0]
          : 'User';

    return {
      id,
      first_name: givenName,
      last_name:
        typeof payload.family_name === 'string'
          ? payload.family_name
          : undefined,
      username:
        typeof payload.preferred_username === 'string'
          ? payload.preferred_username
          : undefined,
      photo_url:
        typeof payload.picture === 'string' ? payload.picture : undefined,
    };
  }

  isAdmin(userId: number): boolean {
    const adminIds = this.configService
      .get<string>('TELEGRAM_ADMIN_IDS', '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .map(Number);

    return adminIds.includes(userId);
  }
}
