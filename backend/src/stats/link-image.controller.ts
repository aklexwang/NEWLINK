import { Controller, Get, NotFoundException, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LinkImageService } from './link-image.service';

/** 기사 미리보기 사진 (우리 서버가 서명한 주소만) — <img> 로 불러서 인증 헤더 없음 */
@Controller('media/link-image')
export class LinkImageController {
  constructor(private readonly images: LinkImageService) {}

  @Get()
  async get(
    @Query('u') u: string,
    @Query('s') s: string,
    @Res() res: Response,
  ) {
    if (!u || !s || u.length > 2000 || !this.images.verify(u, s))
      throw new NotFoundException();
    const img = await this.images.get(u);
    if (!img) throw new NotFoundException();
    res.setHeader('Content-Type', img.mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.send(img.data);
  }
}
