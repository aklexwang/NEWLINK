import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { TelegramAdminGuard } from '../auth/telegram-admin.guard';
import { TelegramAuthGuard } from '../auth/telegram-auth.guard';
import { JwtAuthService } from '../auth/jwt-auth.service';
import type { Request } from 'express';
import { Req } from '@nestjs/common';
import { Popup } from './popup.entity';
import { PopupSeen } from './popup-seen.entity';

const shape = (p: Popup) => ({
  id: p.id,
  design: p.design,
  name: p.name,
  title: p.title,
  body: p.body,
  buttonText: p.buttonText,
  linkUrl: p.linkUrl,
  startsAt: p.startsAt,
  endsAt: p.endsAt,
  isActive: p.isActive,
});

/** 회원앱: 지금 띄울 팝업 (로그인 안 해도 본다) */
@Controller('popups')
export class PopupsController {
  constructor(
    @InjectRepository(Popup) private readonly popups: Repository<Popup>,
    @InjectRepository(PopupSeen)
    private readonly seen: Repository<PopupSeen>,
    private readonly jwt: JwtAuthService,
  ) {}

  /**
   * 로그인한 회원이면 그 번호를 꺼낸다 (1/2).
   * 로그인 안 한 손님이면 null — 그때는 예전처럼 기기에만 적는다.
   */
  private memberId(req: Request): number | null {
    const auth = req.headers?.authorization;
    if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return null;
    const token = auth.slice('Bearer '.length).trim();
    if (!token) return null;
    try {
      const payload = this.jwt.verify(token);
      const id = Number(payload?.telegramId);
      return Number.isFinite(id) && id > 0 ? id : null;
    } catch {
      return null;
    }
  }

  @Get('active')
  async active(@Req() req: Request) {
    const now = new Date();
    const rows = await this.popups.find({
      where: {
        isActive: true,
        startsAt: LessThanOrEqual(now),
        endsAt: MoreThanOrEqual(now),
      },
      order: { startsAt: 'DESC' },
      take: 3,
    });
    // 1/2: 이미 확인한 팝업은 빼고 준다 (기기가 아니라 회원 번호 기준)
    const telegramId = this.memberId(req);
    if (!telegramId || !rows.length) return { items: rows.map(shape) };
    const done = await this.seen.find({ where: { telegramId } });
    const doneIds = new Set(done.map((d) => d.popupId));
    return { items: rows.filter((p) => !doneIds.has(p.id)).map(shape) };
  }

  /** 회원이 [확인]을 누르면 서버에 적어 둔다 (1/2). 손님이면 아무것도 안 한다 */
  @Post(':id/seen')
  async markSeen(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const telegramId = this.memberId(req);
    if (!telegramId) return { ok: true, saved: false };
    const already = await this.seen.findOne({
      where: { popupId: id, telegramId },
    });
    if (!already)
      await this.seen
        .save({ popupId: id, telegramId, seenAt: new Date() })
        .catch(() => undefined); // 같은 순간에 두 번 눌러도 문제없게
    return { ok: true, saved: true };
  }
}

/** 어드민: 팝업 관리 */
@Controller('admin/popups')
@UseGuards(TelegramAuthGuard, TelegramAdminGuard)
export class AdminPopupsController {
  constructor(
    @InjectRepository(Popup) private readonly popups: Repository<Popup>,
  ) {}

  @Get()
  async list() {
    const rows = await this.popups.find({ order: { startsAt: 'DESC' }, take: 100 });
    return { items: rows.map(shape) };
  }

  @Post()
  async create(@Body() body: Partial<Popup>) {
    const row = this.popups.create({
      design: body.design === 'newyear2027' ? 'newyear2027' : 'plain',
      name: (body.name ?? '팝업').slice(0, 80),
      title: body.title?.slice(0, 100) ?? null,
      body: body.body ?? null,
      buttonText: (body.buttonText || '확인').slice(0, 30),
      linkUrl: body.linkUrl?.slice(0, 300) || null,
      startsAt: new Date(body.startsAt ?? Date.now()),
      endsAt: new Date(body.endsAt ?? Date.now() + 86_400_000),
      isActive: body.isActive !== false,
    });
    return shape(await this.popups.save(row));
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Partial<Popup>,
  ) {
    const row = await this.popups.findOne({ where: { id } });
    if (!row) return { ok: false };
    if (body.design) row.design = body.design === 'newyear2027' ? 'newyear2027' : 'plain';
    if (body.name != null) row.name = body.name.slice(0, 80);
    if (body.title !== undefined) row.title = body.title?.slice(0, 100) ?? null;
    if (body.body !== undefined) row.body = body.body ?? null;
    if (body.buttonText) row.buttonText = body.buttonText.slice(0, 30);
    if (body.linkUrl !== undefined) row.linkUrl = body.linkUrl?.slice(0, 300) || null;
    if (body.startsAt) row.startsAt = new Date(body.startsAt);
    if (body.endsAt) row.endsAt = new Date(body.endsAt);
    if (body.isActive !== undefined) row.isActive = Boolean(body.isActive);
    return shape(await this.popups.save(row));
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.popups.delete({ id });
    return { ok: true };
  }
}
