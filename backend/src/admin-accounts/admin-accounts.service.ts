import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { compare, hash, hashSync } from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { AdminAccount } from './admin-account.entity';
import { AdminOtpService } from '../auth/admin-otp.service';
import {
  generateOtpSecret,
  otpauthUrl,
  verifyTotp,
} from '../auth/admin-otp.logic';

const OTP_PENDING_MS = 10 * 60 * 1000;

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,40}$/;
const MIN_PASSWORD = 8;
const ACTIVE_CACHE_MS = 30_000;

export function validateSubAdminUsername(raw: string, owner: string): string {
  const username = (raw ?? '').trim().toLowerCase();
  if (!USERNAME_RE.test(username))
    throw new BadRequestException('아이디는 영문·숫자·_ . - 로 3~40자예요');
  if (owner && username === owner.trim().toLowerCase())
    throw new BadRequestException('주 관리자 아이디와 같을 수 없어요');
  return username;
}

export function validateSubAdminPassword(raw: string): string {
  const password = raw ?? '';
  if (password.length < MIN_PASSWORD || password.length > 72)
    throw new BadRequestException('비밀번호는 8~72자로 정해 주세요');
  return password;
}

/** 하위 어드민 계정 관리 + 로그인 확인 */
@Injectable()
export class AdminAccountsService {
  private dummyHash: string | null = null;
  private readonly activeCache = new Map<
    string,
    { ok: boolean; otp: boolean; at: number }
  >();
  private readonly otpPending = new Map<
    string,
    { secret: string; expiresAt: number }
  >();

  constructor(
    @InjectRepository(AdminAccount)
    private readonly repo: Repository<AdminAccount>,
    private readonly config: ConfigService,
    private readonly otp: AdminOtpService,
  ) {}

  private ownerName(): string {
    return (this.config.get<string>('ADMIN_USERNAME') ?? '').trim();
  }

  /** 아이디·비밀번호가 맞는 켜진 하위 계정. 없어도 bcrypt 는 한 번 돌린다(시간 차 방지). */
  async verifyLogin(
    username: string,
    password: string,
  ): Promise<AdminAccount | null> {
    const name = (username ?? '').trim().toLowerCase();
    const row = USERNAME_RE.test(name)
      ? await this.repo.findOneBy({ username: name })
      : null;
    const target = row?.isActive ? row.passwordHash : this.getDummyHash();
    let ok = false;
    try {
      ok = await compare(password ?? '', target);
    } catch {
      ok = false;
    }
    return ok && row?.isActive ? row : null;
  }

  async touchLogin(id: string, ip: string) {
    await this.repo.update(id, {
      lastLoginAt: new Date(),
      lastLoginIp: (ip ?? '').replace(/^::ffff:/, '').slice(0, 45) || null,
    });
  }

  /** 토큰을 쓸 때마다: 꺼지거나 지운 계정이면 바로(최대 30초 안에) 막힌다 */
  async isActive(id: string): Promise<boolean> {
    return (await this.state(id)).ok;
  }

  /** 켜져 있는지 + OTP 등록했는지 */
  async state(id: string): Promise<{ ok: boolean; otp: boolean }> {
    const hit = this.activeCache.get(id);
    if (hit && Date.now() - hit.at < ACTIVE_CACHE_MS) return hit;
    const row = await this.repo.findOne({
      where: { id },
      select: ['id', 'isActive', 'otpSecret'],
    });
    const next = {
      ok: Boolean(row?.isActive),
      otp: Boolean(row?.otpSecret),
      at: Date.now(),
    };
    this.activeCache.set(id, next);
    return next;
  }

  /** 로그인 2단계: 이 하위 계정의 6자리가 맞는지 (같은 번호 재사용 막음) */
  async verifyOtp(account: AdminAccount, code: string): Promise<boolean> {
    if (!account.otpSecret) return true;
    const secret = this.otp.decrypt(account.otpSecret);
    if (!secret) return false;
    const step = verifyTotp(secret, code ?? '', {
      lastUsedStep: account.otpLastStep,
    });
    if (step == null) return false;
    await this.repo.update(account.id, { otpLastStep: step });
    return true;
  }

  /** 하위 어드민 본인: OTP 등록 1단계 (QR 주소) */
  startOtpSetup(id: string, label: string) {
    const secret = generateOtpSecret();
    this.otpPending.set(id, { secret, expiresAt: Date.now() + OTP_PENDING_MS });
    return { secret, otpauthUrl: otpauthUrl(secret, label) };
  }

  /** 하위 어드민 본인: OTP 등록 2단계 (앱에 뜬 6자리 확인 후 저장) */
  async confirmOtpSetup(id: string, code: string): Promise<{ ok: boolean }> {
    const pending = this.otpPending.get(id);
    if (!pending || pending.expiresAt < Date.now()) return { ok: false };
    const step = verifyTotp(pending.secret, code ?? '');
    if (step == null) return { ok: false };
    await this.repo.update(id, {
      otpSecret: this.otp.encrypt(pending.secret),
      otpLastStep: step,
    });
    this.otpPending.delete(id);
    this.activeCache.delete(id);
    return { ok: true };
  }

  async me(id: string) {
    const row = await this.repo.findOneBy({ id });
    if (!row) throw new NotFoundException('계정이 없어요');
    return {
      username: row.username,
      memo: row.memo,
      otpRegistered: Boolean(row.otpSecret),
    };
  }

  async list() {
    const rows = await this.repo.find({ order: { createdAt: 'ASC' } });
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      memo: r.memo,
      isActive: r.isActive,
      createdAt: r.createdAt,
      lastLoginAt: r.lastLoginAt,
      lastLoginIp: r.lastLoginIp,
      otpRegistered: Boolean(r.otpSecret),
    }));
  }

  async create(input: { username: string; password: string; memo?: string }) {
    const username = validateSubAdminUsername(input.username, this.ownerName());
    const password = validateSubAdminPassword(input.password);
    if (await this.repo.findOneBy({ username }))
      throw new ConflictException('이미 있는 아이디예요');
    const row = this.repo.create({
      id: randomUUID(),
      username,
      passwordHash: await hash(password, 12),
      memo: input.memo?.trim().slice(0, 100) || null,
      isActive: true,
      lastLoginAt: null,
      lastLoginIp: null,
    });
    await this.repo.save(row);
    return { id: row.id, username };
  }

  async update(
    id: string,
    input: {
      isActive?: boolean;
      memo?: string;
      password?: string;
      resetOtp?: boolean;
    },
  ) {
    const row = await this.repo.findOneBy({ id });
    if (!row) throw new NotFoundException('계정이 없어요');
    // 휴대폰 잃어버림 등: 주 관리자가 OTP 를 지우면 다음 로그인 때 다시 등록한다
    if (input.resetOtp) {
      row.otpSecret = null;
      row.otpLastStep = null;
    }
    if (typeof input.isActive === 'boolean') row.isActive = input.isActive;
    if (typeof input.memo === 'string')
      row.memo = input.memo.trim().slice(0, 100) || null;
    if (typeof input.password === 'string' && input.password)
      row.passwordHash = await hash(
        validateSubAdminPassword(input.password),
        12,
      );
    await this.repo.save(row);
    this.activeCache.delete(id);
    return { ok: true };
  }

  async remove(id: string) {
    await this.repo.delete({ id });
    this.activeCache.delete(id);
    return { ok: true };
  }

  private getDummyHash(): string {
    if (!this.dummyHash)
      this.dummyHash = hashSync(randomBytes(16).toString('hex'), 12);
    return this.dummyHash;
  }
}
