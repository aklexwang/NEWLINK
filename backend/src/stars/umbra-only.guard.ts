import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * 달 기능이 쓰이는 회원 주소에서 온 요청만 받는다.
 * 12/28 ~ 12/30: umbra 주소만. 12/30 사장님 지시 — 2027년 1월 1일 0시부터 두 주소 다
 * 쓰기로 해서 기존 회원 주소(newlink-bez.pages.dev)도 함께 받는다.
 * 기존 회원앱 화면에는 아직 달맞이가 없어서, 화면을 올리기 전까지는 회원에게 아무 변화가 없다.
 */
@Injectable()
export class UmbraOnlyGuard implements CanActivate {
  private hosts(): string[] {
    const raw = (process.env.STARS_HOSTS ?? '').trim();
    if (raw) return raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    return ['newlink-bez.pages.dev', 'localhost', '127.0.0.1'];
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
