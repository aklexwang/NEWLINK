import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { confirmSubOtpSetup, startSubOtpSetup } from '../../api/admin';
import { adminApiErrorMessage } from '../../utils/adminApiError';

/** 하위 어드민 첫 로그인: Google OTP 를 등록해야 어드민을 쓸 수 있다 */
export function SubOtpSetupScreen({ onDone, onLogout }: { onDone: () => void; onLogout: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setError('');
    try {
      const res = await startSubOtpSetup();
      const qr = await QRCode.toDataURL(res.otpauthUrl, { margin: 1, width: 220 });
      setSetup({ secret: res.secret, qr });
    } catch (e) {
      setError(adminApiErrorMessage(e, 'QR 을 만들지 못했어요.'));
    }
  };
  useEffect(() => {
    void start();
  }, []);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await confirmSubOtpSetup(code);
      if (res.ok) onDone();
      else setError('번호가 맞지 않거나 10분이 지났어요. 앱의 지금 번호를 다시 넣어 주세요.');
    } catch (e) {
      setError(adminApiErrorMessage(e, '확인하지 못했어요.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-[var(--hz-shadow)]">
        <h1 className="text-xl font-bold">Google OTP 등록</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          하위 어드민은 처음 한 번 Google OTP 를 등록해야 어드민을 쓸 수 있어요. 다음부터는 로그인할 때 6자리 번호를
          넣어요.
        </p>
        {setup ? (
          <>
            <img src={setup.qr} alt="Google OTP 등록 QR" className="mx-auto mt-4 h-[220px] w-[220px] rounded-xl ring-1 ring-border" />
            <ol className="mt-4 space-y-1.5 text-sm">
              <li>1. 휴대폰 Google OTP 앱에서 [+] → [QR 코드 스캔]으로 위 QR 을 찍어 주세요.</li>
              <li>
                QR 이 안 되면 [설정 키 입력]에 이 키를 넣어도 돼요:
                <div className="mt-1 break-all rounded-lg bg-muted px-2 py-1 font-mono text-xs">{setup.secret}</div>
              </li>
              <li>2. 앱에 뜬 6자리를 아래에 넣고 [등록 완료]를 눌러 주세요.</li>
            </ol>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              placeholder="6자리"
              className="mt-3 w-full rounded-xl bg-background px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.3em] ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50"
            />
            <button
              type="button"
              disabled={busy || code.length !== 6}
              onClick={() => void confirm()}
              className="mt-3 h-11 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-40"
            >
              {busy ? '확인 중…' : '등록 완료'}
            </button>
          </>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">QR 만드는 중…</p>
        )}
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        <button type="button" onClick={onLogout} className="mt-4 w-full text-center text-xs text-muted-foreground underline">
          로그아웃
        </button>
      </div>
    </div>
  );
}
