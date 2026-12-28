import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * 별 기능은 아직 시험 중 — umbra 주소에서 온 요청만 받는다 (12/28 사장님 지시).
 * 기존 회원 주소(newlink-bez.pages.dev)에서는 404 라 별이 쌓이지도, 보이지도 않는다.
 */
@Injectable()
export class UmbraOnlyGuard implements CanActivate {
  private hosts(): string[] {
    const raw = (process.env.STARS_HOSTS ?? '').trim();
    if (raw) return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    return ['umbra.newlink-bez.pages.dev', 'localhost', '127.0.0.1'];
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const source = (req.headers.origin ?? req.headers.referer ?? '') as string;
    let host = '';
    try {
      host = source ? new URL(source).hostname.toLowerCase() : '';
    } catch {
      host = '';
    }
    const ok = this.hosts().some((h) => host === h || host.endsWith('.' + h));
    if (!ok) throw new NotFoundException();
    return true;
  }
}
