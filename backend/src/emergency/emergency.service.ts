import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AppSetting } from '../ads/app-setting.entity';
import { EmergencyAck } from './emergency-ack.entity';

export type EmergencyNotice = {
  on: boolean;
  version: number;
  title: string;
  body: string;
  link: string;
  button: string;
};

const KEYS = {
  on: 'emergency:on',
  version: 'emergency:version',
  title: 'emergency:title',
  body: 'emergency:body',
  link: 'emergency:link',
  button: 'emergency:button',
} as const;

const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '';

/**
 * 비상 공지 (12/17 사장님): 텔레링크를 여는 사람(회원·방문자 모두)에게 어느 화면이든 위에 띄우고,
 * [확인]을 한 번 누르면 그 공지는 다시 안 뜬다. 어드민이 "다시 확인받기"로 고치면 번호가 올라가 모두에게 다시 뜬다.
 */
@Injectable()
export class EmergencyService {
  private cached: { at: number; value: EmergencyNotice } | null = null;

  constructor(
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    @InjectRepository(EmergencyAck)
    private readonly acks: Repository<EmergencyAck>,
  ) {}

  async get(): Promise<EmergencyNotice> {
    if (this.cached && Date.now() - this.cached.at < 30_000)
      return this.cached.value;
    const rows = await this.settings.find({
      where: { key: In(Object.values(KEYS)) },
    });
    const m = new Map(rows.map((r) => [r.key, r.value]));
    const value: EmergencyNotice = {
      on: m.get(KEYS.on) === '1',
      version: Number(m.get(KEYS.version) ?? 0) || 0,
      title: m.get(KEYS.title) ?? '',
      body: m.get(KEYS.body) ?? '',
      link: m.get(KEYS.link) ?? '',
      button: m.get(KEYS.button) ?? '',
    };
    this.cached = { at: Date.now(), value };
    return value;
  }

  /** 회원·방문자용: 켜져 있고 이 사람이 아직 확인 안 한 공지만 */
  async forUser(telegramId: number) {
    const n = await this.get();
    if (!n.on || n.version <= 0 || !(n.title || n.body))
      return { notice: null };
    const ack = await this.acks.findOne({ where: { telegramId } });
    if (ack && ack.version >= n.version) return { notice: null };
    return {
      notice: {
        version: n.version,
        title: n.title,
        body: n.body,
        link: n.link || null,
        button: n.button || null,
      },
    };
  }

  async ack(telegramId: number, version: number) {
    if (!Number.isInteger(version) || version <= 0) return { ok: false };
    await this.acks.save({ telegramId, version, ackedAt: new Date() });
    return { ok: true };
  }

  async save(input: {
    on?: boolean;
    title?: unknown;
    body?: unknown;
    link?: unknown;
    button?: unknown;
    reshow?: boolean;
  }) {
    const cur = await this.get();
    const title =
      input.title !== undefined ? clean(input.title, 80) : cur.title;
    const body = input.body !== undefined ? clean(input.body, 450) : cur.body;
    const link = input.link !== undefined ? clean(input.link, 300) : cur.link;
    const button =
      input.button !== undefined ? clean(input.button, 30) : cur.button;
    if (link && !/^https:\/\/(t\.me|telegram\.me)\//i.test(link))
      throw new BadRequestException(
        '링크는 https://t.me/… 주소만 넣을 수 있어요.',
      );
    const on = input.on ?? cur.on;
    if (on && !title && !body)
      throw new BadRequestException('제목이나 내용을 넣어 주세요.');
    // 처음 켤 때, 또는 "다시 확인받기"를 고르면 번호를 올려 모두에게 다시 뜨게
    const version =
      cur.version <= 0 || input.reshow ? cur.version + 1 : cur.version;
    const entries: Array<[string, string]> = [
      [KEYS.on, on ? '1' : '0'],
      [KEYS.version, String(version)],
      [KEYS.title, title],
      [KEYS.body, body],
      [KEYS.link, link],
      [KEYS.button, button],
    ];
    await this.settings.save(entries.map(([key, value]) => ({ key, value })));
    this.cached = null;
    return this.adminView();
  }

  async adminView() {
    const n = await this.get();
    const acked = n.version
      ? await this.acks.count({ where: { version: n.version } })
      : 0;
    return { ...n, acked };
  }
}
