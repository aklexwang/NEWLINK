import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { SavedPhotosService } from './saved-photos.service';

/** 저장해 둔 고른 방 게시글 사진 (12/17) — <img> 로 불러서 인증 헤더 없음 */
@Controller('media/saved-photo')
export class SavedPhotoController {
  constructor(private readonly saved: SavedPhotosService) {}

  @Get(':id')
  async get(@Param('id') id: string, @Res() res: Response) {
    const buf = await this.saved.file(id);
    if (!buf) throw new NotFoundException();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  }
}
