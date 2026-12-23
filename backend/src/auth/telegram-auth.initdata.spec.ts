import { createHmac } from 'node:crypto';

// jose 는 ESM 이라 jest 가 그대로 읽지 못한다. 여기선 쓰지 않으므로 비워 둔다
jest.mock('jose', () => ({
  createRemoteJWKSet: jest.fn(),
  jwtVerify: jest.fn(),
}));
import { ConfigService } from '@nestjs/config';
import { TelegramAuthService } from './telegram-auth.service';

/** 미니앱이 보내는 initData 를 그 봇 토큰으로 서명해 만든다 */
function signInitData(botToken: string, telegramId = 777): string {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: telegramId, first_name: '테스트' }),
  });
  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}

const MAIN = '111:main-bot-token';
const BACKUP = '222:backup-bot-token';
const OTHER = '333:someone-elses-bot';

function service(backup?: string) {
  const config = {
    getOrThrow: () => MAIN,
    get: (key: string) => (key === 'BACKUP_BOT_TOKEN' ? backup : undefined),
  } as unknown as ConfigService;
  return new TelegramAuthService(config);
}

describe('미니앱 서명 확인 (본 봇 + 비상용 봇)', () => {
  it('본 봇으로 연 미니앱은 통과한다', () => {
    expect(service().validateInitData(signInitData(MAIN)).user.id).toBe(777);
  });

  it('비상용 봇을 넣지 않으면 그 봇으로 연 미니앱은 막힌다', () => {
    expect(() => service().validateInitData(signInitData(BACKUP))).toThrow();
  });

  it('비상용 봇을 넣으면 그 봇으로 열어도 통과한다', () => {
    const s = service(BACKUP);
    expect(s.validateInitData(signInitData(BACKUP)).user.id).toBe(777);
    expect(s.validateInitData(signInitData(MAIN)).user.id).toBe(777);
  });

  it('비상용 봇을 넣어도 남의 봇은 여전히 막힌다', () => {
    expect(() => service(BACKUP).validateInitData(signInitData(OTHER))).toThrow();
  });

  it('비상용 봇을 쉼표로 여러 개 넣을 수 있다', () => {
    const s = service(` ${BACKUP} , 444:third-bot `);
    expect(s.validateInitData(signInitData('444:third-bot')).user.id).toBe(777);
  });
});
