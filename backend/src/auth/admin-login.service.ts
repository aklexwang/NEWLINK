import {
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { compare, hashSync } from 'bcrypt';
import { randomBytes, timingSafeEqual } from 'crypto';
import { JwtAuthService } from './jwt-auth.service';
import { AdminOtpService } from './admin-otp.service';
import { maskIp } from '../security/security-monitor.logic';
import { AdminAccountsService } from '../admin-accounts/admin-accounts.service';

export const ADMIN_LOGIN_INVALID_MESSAGE =
  '아이디 또는 비밀번호가 올바르지 않습니다';
export const ADMIN_LOGIN_LOCKED_MESSAGE = '잠시 후 다시 시도하세요';
export const ADMIN_OTP_REQUIRED = 'otp_required';
export const ADMIN_OTP_INVALID = 'otp_invalid';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

type Attempt = {
  failures: number;
  lockedUntil: number | null;
  updatedAt: number;
};

/** 길이가 달라도 timingSafeEqual 을 한 번은 호출한다. */
export function timingSafeEqualString(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, Buffer.alloc(a.length));
    return false;
  }
  return timingSafeEqual(a, b);
}

@Injectable()
export class AdminLoginService {
  private readonly attempts = new Map<string, Attempt>();
  private dummyHash: string | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly jwtAuthService: JwtAuthService,
    @Optional() private readonly otp?: AdminOtpService,
    @Optional() private readonly subAccounts?: AdminAccountsService,
  ) {}

  async login(
    username: string,
    password: string,
    ip: string,
    otpCode?: string,
  ): Promise<{ accessToken: string }> {
    const key = ip.trim() || 'unknown';
    this.dropExpired(key);

    if (this.isLocked(key)) {
      throw new HttpException(
        ADMIN_LOGIN_LOCKED_MESSAGE,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const matched = await this.credentialsMatch(username, password);
    if (!matched) {
      // 주 관리자가 아니면 하위 어드민 계정인지 본다 (OTP 는 주 관리자 전용)
      const sub = await this.subAccounts?.verifyLogin(username, password);
      if (sub) {
        if (sub.otpSecret) {
          if (!otpCode?.trim()) {
            throw new UnauthorizedException({
              message: 'OTP 6자리를 입력해 주세요',
              code: ADMIN_OTP_REQUIRED,
            });
          }
          if (!(await this.subAccounts?.verifyOtp(sub, otpCode))) {
            this.recordFailure(key);
            throw new UnauthorizedException({
              message: 'OTP 번호가 맞지 않아요',
              code: ADMIN_OTP_INVALID,
            });
          }
        }
        this.attempts.delete(key);
        await this.subAccounts?.touchLogin(sub.id, ip).catch(() => undefined);
        return {
          accessToken: this.jwtAuthService.signAdmin(sub.username, {
            accountId: sub.id,
          }),
        };
      }
      this.recordFailure(key);
      throw new UnauthorizedException(ADMIN_LOGIN_INVALID_MESSAGE);
    }

    // 2단계: Google OTP 가 등록돼 있으면 6자리(또는 백업 코드)도 맞아야 한다
    if (this.otp && (await this.otp.isRequired())) {
      if (!otpCode?.trim()) {
        throw new UnauthorizedException({
          message: 'OTP 6자리를 입력해 주세요',
          code: ADMIN_OTP_REQUIRED,
        });
      }
      if (!(await this.otp.verifyLogin(otpCode))) {
        this.recordFailure(key);
        throw new UnauthorizedException({
          message: 'OTP 번호가 맞지 않아요',
          code: ADMIN_OTP_INVALID,
        });
      }
    }

    this.attempts.delete(key);
    return {
      accessToken: this.jwtAuthService.signAdmin(username.trim()),
    };
  }

  private isLocked(ip: string): boolean {
    const row = this.attempts.get(ip);
    return Boolean(row?.lockedUntil && Date.now() < row.lockedUntil);
  }

  private dropExpired(ip: string): void {
    const row = this.attempts.get(ip);
    if (!row) return;
    const now = Date.now();
    if (row.lockedUntil && now >= row.lockedUntil) {
      this.attempts.delete(ip);
      return;
    }
    if (!row.lockedUntil && now - row.updatedAt >= LOCK_MS) {
      this.attempts.delete(ip);
    }
  }

  /** 보안 모니터링용: 로그인 실패가 있는 IP 목록(IP 일부 가림). 어드민 침입 시도 확인용. */
  getFailedAttempts(): Array<{
    ip: string;
    failures: number;
    locked: boolean;
    updatedAt: number;
  }> {
    const now = Date.now();
    const out: Array<{
      ip: string;
      failures: number;
      locked: boolean;
      updatedAt: number;
    }> = [];
    for (const [ip, a] of this.attempts) {
      if (a.failures <= 0) continue;
      out.push({
        ip: maskIp(ip),
        failures: a.failures,
        locked: a.lockedUntil != null && a.lockedUntil > now,
        updatedAt: a.updatedAt,
      });
    }
    return out.sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 50);
  }

  private recordFailure(ip: string): void {
    const now = Date.now();
    const failures = (this.attempts.get(ip)?.failures ?? 0) + 1;
    this.attempts.set(ip, {
      failures,
      lockedUntil: failures >= MAX_FAILURES ? now + LOCK_MS : null,
      updatedAt: now,
    });
  }

  /**
   * 아이디가 틀려도 bcrypt.compare 는 항상 실행한다.
   * 해시가 없으면 더미 해시로 비교해 설정 유무가 시간에 드러나지 않게 한다.
   */
  private async credentialsMatch(
    username: string,
    password: string,
  ): Promise<boolean> {
    const expectedUsername = (
      this.configService.get<string>('ADMIN_USERNAME') ?? ''
    ).trim();
    const configuredHash = cleanHash(
      this.configService.get<string>('ADMIN_PASSWORD_HASH') ?? '',
    );
    const hashValid = BCRYPT_HASH.test(configuredHash);
    const hash = hashValid ? configuredHash : this.getDummyHash();

    const usernameOk = timingSafeEqualString(username.trim(), expectedUsername);

    let passwordOk = false;
    try {
      passwordOk = await compare(password, hash);
    } catch {
      passwordOk = false;
    }

    return hashValid && expectedUsername.length > 0 && usernameOk && passwordOk;
  }

  private getDummyHash(): string {
    if (!this.dummyHash) {
      this.dummyHash = hashSync(randomBytes(32).toString('hex'), 12);
    }
    return this.dummyHash;
  }
}

function cleanHash(raw: string): string {
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}
