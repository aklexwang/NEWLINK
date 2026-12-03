import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { isIP } from 'net';
import { recordRequest } from './common/slow-request.monitor';
import { AppModule } from './app.module';
import {
  isCorsOriginAllowed,
  parseCorsOrigins,
} from './security/cors-origin.logic';

function ensureUploadDirs() {
  const root = join(process.cwd(), 'uploads');
  for (const dir of [root, join(root, 'channels'), join(root, 'categories')]) {
    mkdirSync(dir, { recursive: true });
  }
}

async function bootstrap() {
  ensureUploadDirs();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Render 등 프록시 한 단계 뒤의 클라이언트 IP (관리자 로그인 잠금)
  app.set('trust proxy', 1);
  // 화면 응답 속도 감시 (경로·걸린 시간만 메모리에 24시간)
  app.use(
    (
      req: { method: string; originalUrl?: string; url: string },
      res: { on: (ev: string, cb: () => void) => void },
      next: () => void,
    ) => {
      const started = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        recordRequest(req.method, req.originalUrl ?? req.url, ms);
      });
      next();
    },
  );
  // Render 앞단은 Cloudflare 라서 req.ip 가 Cloudflare 주소가 된다.
  // Cloudflare 가 넣어 주는 실제 접속자 IP(CF-Connecting-IP)가 있으면 그걸 쓴다.
  app.use(
    (
      req: { headers: Record<string, unknown> },
      _res: unknown,
      next: () => void,
    ) => {
      const cf = req.headers['cf-connecting-ip'];
      const ip = typeof cf === 'string' ? cf.trim() : '';
      if (ip && isIP(ip)) {
        Object.defineProperty(req, 'ip', {
          value: ip,
          configurable: true,
          enumerable: true,
        });
      }
      next();
    },
  );
  // 서버 종류(Express)를 알리지 않고, 기본 보안 헤더를 붙인다
  app.disable('x-powered-by');
  app.use(
    (
      _req: unknown,
      res: { setHeader(name: string, value: string): void },
      next: () => void,
    ) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
      next();
    },
  );
  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/api/uploads/',
  });
  app.setGlobalPrefix('api');
  // 회원 사이트·커스텀 도메인·미리보기 배포만 허용 (이전엔 모든 출처 허용)
  const corsAllowList = parseCorsOrigins(process.env.CORS_ORIGINS);
  app.enableCors({
    origin(origin, callback) {
      callback(null, isCorsOriginAllowed(origin ?? undefined, corsAllowList));
    },
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  console.log(`TellLink API listening on 0.0.0.0:${port}`);
}
void bootstrap();
