import {
  Headers,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { StoredImagesService } from './stored-images.service';

@Controller('images')
export class StoredImagesController {
  constructor(private readonly images: StoredImagesService) {}

  /** 누구나 볼 수 있는 이미지. id 가 바뀌지 않으므로 오래 캐시한다 */
  @Get(':id')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
    @Headers('range') range?: string,
  ) {
    const { mime, data } = await this.images.read(id);
    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // SVG 안의 스크립트가 실행되지 않게
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
    // 영상: 폰(특히 아이폰)은 조금씩 나눠 받아야 재생한다 (Range 요청)
    const part = parseByteRange(range, data.length);
    if (part) {
      res.status(206);
      res.setHeader(
        'Content-Range',
        `bytes ${part.start}-${part.end}/${data.length}`,
      );
      res.setHeader('Content-Length', String(part.end - part.start + 1));
      res.end(data.subarray(part.start, part.end + 1));
      return;
    }
    res.end(data);
  }
}

/** "bytes=0-1023" 같은 요청 범위 (잘못되면 null → 전체를 보냄) */
export function parseByteRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header ?? '').trim());
  if (!m || size <= 0) return null;
  let start: number;
  let end: number;
  if (m[1] === '' && m[2] !== '') {
    const n = Number(m[2]);
    if (!n) return null;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start > end ||
    start >= size
  )
    return null;
  return { start, end };
}
