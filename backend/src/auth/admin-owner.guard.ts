import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthenticatedRequest } from './telegram-auth.guard';

/** 주 관리자(사장님)만. 하위 어드민 토큰은 막는다. TelegramAuthGuard 뒤에 둔다. */
@Injectable()
export class AdminOwnerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.adminTier === 'sub')
      throw new ForbiddenException('주 관리자만 쓸 수 있어요');
    return true;
  }
}
