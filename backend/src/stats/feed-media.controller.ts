import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ProtectedPostService } from './protected-post.service';

/** 보호 채널 피드 사진 (이미 읽어 둔 것만, 허용된 방만) — <img> 로 불러서 인증 헤더 없음 */
@Controller('media/feed-protected')
export class FeedMediaController {
  constructor(private readonly protectedPosts: ProtectedPostService) {}

  @Get(':name')
  async get(@Param('name') name: string, @Res() res: Response) {
    const buf = await this.protectedPosts.file(name);
    if (!buf) throw new NotFoundException();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=21600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  }
}
