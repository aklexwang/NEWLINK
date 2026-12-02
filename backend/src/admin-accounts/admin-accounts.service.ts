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
  private readonly activeCache = new Map<string, { ok: boolean; at: number }>();

  constructor(
    @InjectRepository(AdminAccount)
    private readonly repo: Repository<AdminAccount>,
    private readonly config: ConfigService,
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
    const hit = this.activeCache.get(id);
    if (hit && Date.now() - hit.at < ACTIVE_CACHE_MS) return hit.ok;
    const row = await this.repo.findOne({
      where: { id },
      select: ['id', 'isActive'],
    });
    const ok = Boolean(row?.isActive);
    this.activeCache.set(id, { ok, at: Date.now() });
    return ok;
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
    input: { isActive?: boolean; memo?: string; password?: string },
  ) {
    const row = await this.repo.findOneBy({ id });
    if (!row) throw new NotFoundException('계정이 없어요');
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
