import { useCallback, useEffect, useState } from 'react';
import {
  createPrediction,
  deletePrediction,
  getStarSettings,
  grantStars,
  handleGiftRequest,
  listAdminPredictions,
  listGiftRequests,
  listStarMembers,
  saveStarSettings,
  settlePrediction,
  voidPrediction,
  type StarGiftRow,
  type StarMemberRow,
  type StarPrediction,
  type StarSettings,
} from '../../api/stars';
import { useToast } from '../../providers/ToastProvider';

/** 날짜를 datetime-local 입력 값(YYYY-MM-DDTHH:mm)으로 */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const card = 'rounded-2xl border border-nl-line bg-nl-card p-4';
const label = 'text-[12px] font-bold text-nl-muted';
const input =
  'mt-1 w-full rounded-lg border border-nl-line bg-nl-elev px-3 py-2 text-[14px] text-nl-text outline-none';
const btn =
  'rounded-lg bg-[#9cc4ee] px-3 py-2 text-[13px] font-bold text-[#0f1d30] disabled:opacity-40';
const btnGhost =
  'rounded-lg border border-nl-line px-3 py-2 text-[13px] font-bold text-nl-text';

/** 별 (12/28) — 시험 중이라 회원에게는 umbra 주소에서만 보인다 */
export function AdminStarsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'settings' | 'predictions' | 'members' | 'gifts'>('settings');
  const [settings, setSettings] = useState<StarSettings | null>(null);
  const [settingsError, setSettingsError] = useState(false);
  const [predictions, setPredictions] = useState<StarPrediction[]>([]);
  const [members, setMembers] = useState<StarMemberRow[]>([]);
  const [gifts, setGifts] = useState<StarGiftRow[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState({ question: '', optionA: '', optionB: '', closesAt: '' });
  const [grant, setGrant] = useState({ telegramId: '', amount: '1', memo: '' });
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const loadAll = useCallback(() => {
    void getStarSettings()
      .then((s) => {
        setSettings(s);
        setSettingsError(false);
      })
      .catch(() => setSettingsError(true));
    void listAdminPredictions().then(setPredictions).catch(() => undefined);
    void listStarMembers().then(setMembers).catch(() => undefined);
    void listGiftRequests('all').then(setGifts).catch(() => undefined);
  }, []);

  useEffect(loadAll, [loadAll]);

  const patch = async (p: Partial<StarSettings>) => {
    try {
      setSettings(await saveStarSettings(p));
      showToast('저장했어요');
    } catch {
      showToast('저장하지 못했어요');
    }
  };

  const addPrediction = async () => {
    if (!form.question.trim() || !form.optionA.trim() || !form.optionB.trim() || !form.closesAt) {
      showToast('내용·보기 2개·마감시각을 모두 넣어 주세요');
      return;
    }
    try {
      await createPrediction({ ...form, closesAt: new Date(form.closesAt).toISOString() });
      setForm({ question: '', optionA: '', optionB: '', closesAt: '' });
      setPredictions(await listAdminPredictions());
      showToast('예감을 올렸어요');
    } catch {
      showToast('올리지 못했어요');
    }
  };

  const settle = async (id: string, answer: 'a' | 'b') => {
    try {
      const r = (await settlePrediction(id, answer)) as { winners?: number };
      setPredictions(await listAdminPredictions());
      showToast(`정산 끝 — ${r.winners ?? 0}명이 별을 받았어요`);
    } catch {
      showToast('정산하지 못했어요');
    }
  };

  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-[20px] font-extrabold text-nl-text">별 · 별마당</h1>
        <p className="mt-1 text-[12.5px] text-nl-muted">
          시험 중 — 회원 화면에는 <b>umbra.newlink-bez.pages.dev</b> 에서만 보입니다. 기존 주소에는
          별이 쌓이지도, 나오지도 않습니다.
        </p>
      </div>

      <div className="flex gap-1.5">
        {([
          ['settings', '설정'],
          ['predictions', '예감 문제'],
          ['members', '회원 별'],
          ['gifts', '선물 신청'],
        ] as const).map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-2 text-[13px] font-bold ${
              tab === key ? 'bg-[#9cc4ee] text-[#0f1d30]' : 'bg-nl-elev text-nl-muted'
            }`}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === 'settings' && !settings && (
        <div className={card}>
          <p className="text-[14px] font-bold text-nl-text">
            {settingsError ? '서버에서 설정을 불러오지 못했어요' : '불러오는 중…'}
          </p>
          {settingsError && (
            <p className="mt-1 text-[12.5px] text-nl-muted">
              서버 재배포 중이면 몇 분 뒤에 됩니다. 계속 안 되면 알려 주세요.
            </p>
          )}
          <button type="button" className={`${btn} mt-3`} onClick={loadAll}>
            다시 불러오기
          </button>
        </div>
      )}
      {tab === 'settings' && settings && (
        <div className={card}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className={label}>켜기 / 끄기</span>
              <button
                type="button"
                onClick={() => void patch({ enabled: !settings.enabled })}
                className={`mt-1 w-full rounded-lg py-2 text-[13px] font-bold ${
                  settings.enabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-nl-elev text-nl-muted'
                }`}
              >
                {settings.enabled ? '켜짐 — 회원에게 별이 보입니다' : '꺼짐'}
              </button>
            </div>
            <div>
              <span className={label}>하루가 바뀌는 시각 (한국시간)</span>
              <select
                className={input}
                value={settings.resetHour}
                onChange={(e) => void patch({ resetHour: Number(e.target.value) })}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}시
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className={label}>하루에 주는 별</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.dailyStars}
                onBlur={(e) => void patch({ dailyStars: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>가입 축하 별 (0이면 안 줌)</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.signupStars}
                onBlur={(e) => void patch({ signupStars: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>한 번에 걸 수 있는 별 — 최소</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.betMin}
                onBlur={(e) => void patch({ betMin: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>한 번에 걸 수 있는 별 — 최대</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.betMax}
                onBlur={(e) => void patch({ betMax: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>선물 신청이 열리는 별</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.giftThreshold}
                onBlur={(e) => void patch({ giftThreshold: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>
      )}

      {tab === 'predictions' && (
        <>
          <div className={card}>
            <h2 className="text-[15px] font-bold text-nl-text">새 예감 올리기</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <span className={label}>질문</span>
                <input
                  className={input}
                  placeholder="예: 올해 첫눈은 12월에 올까?"
                  value={form.question}
                  onChange={(e) => setForm({ ...form, question: e.target.value })}
                />
              </div>
              <div>
                <span className={label}>보기 1</span>
                <input
                  className={input}
                  placeholder="온다"
                  value={form.optionA}
                  onChange={(e) => setForm({ ...form, optionA: e.target.value })}
                />
              </div>
              <div>
                <span className={label}>보기 2</span>
                <input
                  className={input}
                  placeholder="안 온다"
                  value={form.optionB}
                  onChange={(e) => setForm({ ...form, optionB: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <span className={label}>마감까지</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(
                    [
                      ['1시간', 60],
                      ['3시간', 180],
                      ['6시간', 360],
                      ['12시간', 720],
                      ['내일', 1440],
                      ['3일', 4320],
                      ['7일', 10080],
                    ] as const
                  ).map(([text, minutes]) => {
                    const at = new Date(Date.now() + minutes * 60000);
                    const picked = form.closesAt === toLocalInput(at);
                    return (
                      <button
                        key={text}
                        type="button"
                        onClick={() => setForm({ ...form, closesAt: toLocalInput(at) })}
                        className={`rounded-lg px-3 py-2 text-[13px] font-bold ${
                          picked ? 'bg-[#9cc4ee] text-[#0f1d30]' : 'bg-nl-elev text-nl-muted'
                        }`}
                      >
                        {text} 뒤
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-[13px] text-nl-text">
                    {form.closesAt
                      ? `마감: ${new Date(form.closesAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
                      : '마감까지 얼마나 둘지 골라 주세요'}
                  </span>
                  <input
                    type="datetime-local"
                    className="rounded-lg border border-nl-line bg-nl-elev px-2 py-1.5 text-[12.5px] text-nl-muted"
                    value={form.closesAt}
                    onChange={(e) => setForm({ ...form, closesAt: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <button type="button" className={`${btn} mt-3`} onClick={() => void addPrediction()}>
              올리기
            </button>
          </div>

          <div className="space-y-2">
            {predictions.map((p) => (
              <div key={p.id} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-nl-text">{p.question}</p>
                    <p className="mt-1 text-[12px] text-nl-muted">
                      {p.optionA} ⭐{p.totalA} · {p.optionB} ⭐{p.totalB} · 마감{' '}
                      {new Date(p.closesAt).toLocaleString('ko-KR')}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${
                      p.status === 'open'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : p.status === 'settled'
                          ? 'bg-nl-elev text-nl-muted'
                          : 'bg-amber-500/15 text-amber-400'
                    }`}
                  >
                    {p.status === 'open' ? '진행중' : p.status === 'settled' ? '정산됨' : '취소됨'}
                  </span>
                </div>
                {p.status === 'open' && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button type="button" className={btn} onClick={() => void settle(p.id, 'a')}>
                      정답: {p.optionA}
                    </button>
                    <button type="button" className={btn} onClick={() => void settle(p.id, 'b')}>
                      정답: {p.optionB}
                    </button>
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() =>
                        void voidPrediction(p.id)
                          .then(async () => {
                            setPredictions(await listAdminPredictions());
                            showToast('취소하고 별을 돌려줬어요');
                          })
                          .catch(() => showToast('취소하지 못했어요'))
                      }
                    >
                      취소 (별 돌려주기)
                    </button>
                    {p.totalA + p.totalB === 0 && (
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={() => {
                          if (confirmId !== p.id) {
                            setConfirmId(p.id);
                            showToast('한 번 더 누르면 지웁니다');
                            return;
                          }
                          void deletePrediction(p.id)
                            .then(async () => {
                              setConfirmId(null);
                              setPredictions(await listAdminPredictions());
                            })
                            .catch(() => showToast('지우지 못했어요'));
                        }}
                      >
                        {confirmId === p.id ? '한 번 더 누르면 삭제' : '지우기'}
                      </button>
                    )}
                  </div>
                )}
                {p.status === 'settled' && (
                  <p className="mt-2 text-[12px] text-nl-muted">
                    정답: <b className="text-nl-text">{p.answer === 'a' ? p.optionA : p.optionB}</b>
                  </p>
                )}
              </div>
            ))}
            {!predictions.length && (
              <p className="py-8 text-center text-[13px] text-nl-muted">아직 올린 예감이 없어요</p>
            )}
          </div>
        </>
      )}

      {tab === 'members' && (
        <>
          <div className={card}>
            <h2 className="text-[15px] font-bold text-nl-text">회원에게 별 주기 / 거두기</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div>
                <span className={label}>회원 텔레그램 ID</span>
                <input
                  className={input}
                  value={grant.telegramId}
                  onChange={(e) => setGrant({ ...grant, telegramId: e.target.value })}
                />
              </div>
              <div>
                <span className={label}>별 개수 (거둘 땐 -3 처럼)</span>
                <input
                  className={input}
                  value={grant.amount}
                  onChange={(e) => setGrant({ ...grant, amount: e.target.value })}
                />
              </div>
              <div>
                <span className={label}>메모</span>
                <input
                  className={input}
                  value={grant.memo}
                  onChange={(e) => setGrant({ ...grant, memo: e.target.value })}
                />
              </div>
            </div>
            <button
              type="button"
              className={`${btn} mt-3`}
              onClick={() =>
                void grantStars(Number(grant.telegramId), Number(grant.amount), grant.memo)
                  .then(async () => {
                    setMembers(await listStarMembers(q));
                    showToast('처리했어요');
                  })
                  .catch(() => showToast('처리하지 못했어요'))
              }
            >
              주기 / 거두기
            </button>
          </div>

          <div className={card}>
            <input
              className={input}
              placeholder="닉네임·아이디·ID 로 찾기"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                void listStarMembers(e.target.value).then(setMembers);
              }}
            />
            <div className="mt-3 space-y-1.5">
              {members.map((m) => (
                <div
                  key={m.telegramId}
                  className="flex items-center justify-between gap-3 rounded-lg bg-nl-elev px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-bold text-nl-text">
                      {m.name ?? '이름 없음'}{' '}
                      {m.username && <span className="text-nl-muted">@{m.username}</span>}
                    </p>
                    <p className="text-[11.5px] text-nl-muted">
                      ID {m.telegramId} · 마지막 적립 {m.lastDailyDay ?? '-'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 text-[15px] font-extrabold text-[#ffd98a]"
                    onClick={() => setGrant({ ...grant, telegramId: String(m.telegramId) })}
                  >
                    ⭐ {m.balance}
                  </button>
                </div>
              ))}
              {!members.length && (
                <p className="py-6 text-center text-[13px] text-nl-muted">아직 별을 가진 회원이 없어요</p>
              )}
            </div>
          </div>
        </>
      )}

      {tab === 'gifts' && (
        <div className={card}>
          <h2 className="text-[15px] font-bold text-nl-text">선물 신청</h2>
          <p className="mt-1 text-[12px] text-nl-muted">
            앱은 아무것도 주지 않습니다. 목록만 보여 드리니 직접 처리하신 뒤 "처리함"을 눌러 주세요.
          </p>
          <div className="mt-3 space-y-1.5">
            {gifts.map((g) => (
              <div key={g.id} className="rounded-lg bg-nl-elev px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-bold text-nl-text">
                      {g.name ?? '이름 없음'} {g.username && <span className="text-nl-muted">@{g.username}</span>}
                    </p>
                    <p className="text-[11.5px] text-nl-muted">
                      ID {g.telegramId} · 신청 때 ⭐{g.starsAtRequest} · 지금 ⭐{g.balanceNow} ·{' '}
                      {new Date(g.at).toLocaleString('ko-KR')}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${
                      g.status === 'pending'
                        ? 'bg-amber-500/15 text-amber-400'
                        : g.status === 'done'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-nl-elev text-nl-muted'
                    }`}
                  >
                    {g.status === 'pending' ? '대기' : g.status === 'done' ? '처리함' : '거절'}
                  </span>
                </div>
                {g.status === 'pending' && (
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      className={btn}
                      onClick={() =>
                        void handleGiftRequest(g.id, 'done')
                          .then(async () => setGifts(await listGiftRequests('all')))
                          .catch(() => showToast('처리하지 못했어요'))
                      }
                    >
                      처리함
                    </button>
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() =>
                        void handleGiftRequest(g.id, 'reject')
                          .then(async () => setGifts(await listGiftRequests('all')))
                          .catch(() => showToast('처리하지 못했어요'))
                      }
                    >
                      거절
                    </button>
                  </div>
                )}
              </div>
            ))}
            {!gifts.length && (
              <p className="py-6 text-center text-[13px] text-nl-muted">아직 신청이 없어요</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminStarsPage;
