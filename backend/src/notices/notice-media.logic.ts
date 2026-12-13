import { STORED_IMAGE_PREFIX } from '../stored-images/stored-images.service';

/** 공지 첨부: 사진·영상 (공지 하나에 최대 10개) */
export type NoticeMedia = { url: string; type: 'image' | 'video' };
export const NOTICE_MEDIA_MAX = 10;
export const NOTICE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const NOTICE_VIDEO_MAX_BYTES = 20 * 1024 * 1024;

/** 파일 앞부분으로 실제 종류 확인 (확장자·브라우저 말만 믿지 않는다) */
export function sniffNoticeMime(buf: Buffer | undefined): string | null {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return 'image/jpeg';
  if (
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'image/webp';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3)
    return 'video/webm';
  return null;
}

export function mediaTypeOf(mime: string): 'image' | 'video' {
  return mime.startsWith('video/') ? 'video' : 'image';
}

/** 저장된 첨부 목록 읽기 (우리 이미지 주소만, 최대 10개) */
export function parseNoticeMedia(raw: unknown): NoticeMedia[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: NoticeMedia[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const { url, type } = item as { url?: unknown; type?: unknown };
    if (typeof url !== 'string' || !url.startsWith(STORED_IMAGE_PREFIX))
      continue;
    if (!/^[0-9a-f-]{36}$/i.test(url.slice(STORED_IMAGE_PREFIX.length)))
      continue;
    out.push({ url, type: type === 'video' ? 'video' : 'image' });
    if (out.length >= NOTICE_MEDIA_MAX) break;
  }
  return out;
}
