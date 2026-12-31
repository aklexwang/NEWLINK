import { useCallback, useEffect, useState } from 'react';
import {
  createPrediction,
  deletePrediction,
  getSettleBotStatus,
  listCollected,
  getStarSettings,
  grantStars,
  handleGiftRequest,
  listAdminPredictions,
  listGiftRequests,
  hideStarDraft,
  listPredictionBets,
  listStarDrafts,
  publishStarDraft,
  refreshStarDrafts,
  listStarMembers,
  saveStarSettings,
  settlePrediction,
  voidPrediction,
  type StarBetList,
  type StarLedger,
  type StarDraftRow,
  type StarGiftRow,
  type StarMemberRow,
  type StarPrediction,
  type StarSettings,
} from '../../api/stars';
import { useToast } from '../../providers/ToastProvider';
import { MoonIcon } from '../../components/MoonIcon';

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

/** 달 (12/30) — 시험 중이라 회원에게는 umbra 주소에서만 보인다 */
export function AdminStarsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<
    'settings' | 'drafts' | 'predictions' | 'games' | 'members' | 'gifts' | 'collected'
  >(
    'settings',
  );
  // 가져온 예감 거리 (12/30)
  const [drafts, setDrafts] = useState<StarDraftRow[]>([]);
  const [draftEdit, setDraftEdit] = useState<{
    id: string;
    question: string;
    options: string[];
    closesAt: string;
  } | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [settings, setSettings] = useState<StarSettings | null>(null);
  const [settingsError, setSettingsError] = useState(false);
  const [predictions, setPredictions] = useState<StarPrediction[]>([]);
  const [members, setMembers] = useState<StarMemberRow[]>([]);
  const [gifts, setGifts] = useState<StarGiftRow[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ question: string; options: string[]; closesAt: string }>({
    question: '',
    options: ['', ''],
    closesAt: '',
  });
  /** 달을 건 회원 보기 (오른쪽 판) */
  const [betsFor, setBetsFor] = useState<StarBetList | null>(null);
  const [grant, setGrant] = useState({ telegramId: '', amount: '1', memo: '' });
  const [confirmId, setConfirmId] = useState<string | null>(null);
  /** 12/31: 정산 봇이 토니에게 보낼 준비가 됐는지 */
  const [settleBot, setSettleBot] = useState<{ ready: boolean; reason: string | null } | null>(null);
  /** 12/31: 맞힌 사람이 없어 회수한 달 */
  const [collected, setCollected] = useState<StarLedger | null>(null);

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
    void listStarDrafts('new').then(setDrafts).catch(() => undefined);
    void getSettleBotStatus().then(setSettleBot).catch(() => undefined);
    void listCollected().then(setCollected).catch(() => undefined);
  }, []);

  useEffect(() => {
    loadAll();
    // 12/31: 어드민을 열어 둔 채로도 새 신청·새 예감이 보이게 (30초마다, 보고 있을 때만)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadAll();
    }, 30_000);
    const onBack = () => {
      if (document.visibilityState === 'visible') loadAll();
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
    };
  }, [loadAll]);

  const patch = async (p: Partial<StarSettings>) => {
    try {
      setSettings(await saveStarSettings(p));
      showToast('저장했어요');
    } catch {
      showToast('저장하지 못했어요');
    }
  };

  const missing = [
    form.question.trim() ? '' : '질문',
    ...form.options.map((o, i) => (o.trim() ? '' : `보기 ${i + 1}`)),
    form.closesAt.length >= 16 ? '' : '마감 시각',
  ].filter(Boolean);

  const addPrediction = async () => {
    if (missing.length) {
      showToast('안 넣은 칸이 있어요');
      return;
    }
    try {
      await createPrediction({
        question: form.question,
        options: form.options.map((o) => o.trim()).filter(Boolean),
        closesAt: new Date(form.closesAt).toISOString(),
      });
      setForm({ question: '', options: ['', ''], closesAt: '' });
      setPredictions(await listAdminPredictions());
      setTab('games');
      showToast('예감을 올렸어요');
    } catch {
      showToast('올리지 못했어요');
    }
  };

  const settle = async (id: string, answer: number) => {
    try {
      const r = (await settlePrediction(id, answer)) as { winners?: number };
      setPredictions(await listAdminPredictions());
      showToast(`정산 끝 — ${r.winners ?? 0}명이 달을 받았어요`);
    } catch {
      showToast('정산하지 못했어요');
    }
  };

  /** 12/31: 예감 게임 안에서 고른 칸 */
  const [gamePick, setGamePick] = useState<string>('running');

  /** 12/31: 예감 게임 한 장 그리기 (묶음마다 같은 모양으로 쓴다) */
  const gameCard = (p: StarPrediction) => (
              <div key={p.id} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-nl-text">{p.question}</p>
                    <p className="mt-1 text-[12px] text-nl-muted">
                      {p.options.map((o, i) => `${o} ${p.totals[i] ?? 0}개`).join(' · ')} · 마감{' '}
                      {new Date(p.closesAt).toLocaleString('ko-KR', { hour12: false })}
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
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className={btnGhost}
                    onClick={() =>
                      void listPredictionBets(p.id)
                        .then(setBetsFor)
                        .catch(() => showToast('불러오지 못했어요'))
                    }
                  >
                    달 건 회원 보기 ({p.totals.reduce((s, v) => s + v, 0)}개)
                  </button>
                  {/* 12/30: 취소했거나 정산한 예감도 지울 수 있게 (진행중은 건 달이 없을 때만) */}
                  {(p.status !== 'open' || p.totals.reduce((s, v) => s + v, 0) === 0) && (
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
                            showToast('지웠어요');
                          })
                          .catch(() => showToast('지우지 못했어요'));
                      }}
                    >
                      {confirmId === p.id ? '한 번 더 누르면 삭제' : '지우기'}
                    </button>
                  )}
                </div>
                {/* 12/31: 폴리마켓에서 받아 둔 정답을 알려 준다 — 누르는 건 사람이 */}
                {p.sourceAnswer != null && p.status === 'open' && (
                  <p className="mt-2 rounded-xl bg-[#2a2111] px-3 py-2 text-[12.5px] text-[#ffd98a] ring-1 ring-[#5a4620]">
                    🔎 폴리마켓 정답: <b>{p.options[p.sourceAnswer]}</b> — 맞으면 아래 [정답:{' '}
                    {p.options[p.sourceAnswer]}] 을 눌러 정산해 주세요
                  </p>
                )}
                {p.status === 'open' && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.options.map((o, i) => (
                      <button
                        key={o + i}
                        type="button"
                        className={
                          p.sourceAnswer === i
                            ? 'rounded-xl bg-[#ffd98a] px-3 py-2 text-[13px] font-bold text-[#2a2111]'
                            : btn
                        }
                        onClick={() => void settle(p.id, i)}
                      >
                        정답: {o}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() =>
                        void voidPrediction(p.id)
                          .then(async () => {
                            setPredictions(await listAdminPredictions());
                            showToast('취소하고 달을 돌려줬어요');
                          })
                          .catch(() => showToast('취소하지 못했어요'))
                      }
                    >
                      취소 (달 돌려주기)
                    </button>
                  </div>
                )}
                {p.status === 'settled' && p.answer != null && (
                  <p className="mt-2 text-[12px] text-nl-muted">
                    정답: <b className="text-nl-text">{p.options[p.answer]}</b>
                  </p>
                )}
              </div>
  );

  /** 12/31 사장님: 예감 게임을 다섯 칸으로 나눠 쌓는다 */
  const gameGroups = [
    {
      key: 'toSettle',
      title: '정산할 차례',
      hint: '마감됐고 폴리마켓 정답까지 나왔어요. 금색 버튼만 누르면 달이 나갑니다.',
      tone: 'text-[#ffd98a]',
      items: predictions.filter((p) => p.status === 'open' && p.closed && p.sourceAnswer != null),
    },
    {
      key: 'running',
      title: '진행중',
      hint: '',
      tone: 'text-emerald-400',
      items: predictions.filter((p) => p.status === 'open' && !p.closed),
    },
    {
      key: 'waiting',
      title: '마감 · 결과 기다림',
      hint: '',
      tone: 'text-amber-400',
      items: predictions.filter((p) => p.status === 'open' && p.closed && p.sourceAnswer == null),
    },
    {
      key: 'settled',
      title: '끝남',
      hint: '',
      tone: 'text-nl-muted',
      items: predictions.filter((p) => p.status === 'settled'),
    },
    {
      key: 'void',
      title: '취소됨',
      hint: '',
      tone: 'text-rose-400',
      items: predictions.filter((p) => p.status !== 'open' && p.status !== 'settled'),
    },
  ];

  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-[20px] font-extrabold text-nl-text">달 · 달맞이</h1>
        <p className="mt-1 text-[12.5px] text-nl-muted">
          지금은 <b>umbra.newlink-bez.pages.dev</b> 에서만 회원에게 보입니다. <b>2027년 1월 1일</b>에
          기존 회원 주소에도 똑같이 올라갑니다.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ['settings', '설정'],
          ['drafts', '가져온 문제'],
          ['predictions', '예감 올리기'],
          ['games', '예감 게임'],
          ['members', '회원 달'],
          ['gifts', '선물 신청'],
          ['collected', '정산 장부'],
        ] as const).map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              loadAll();
              // 예감 게임을 열면 정산할 게 있을 때 그 칸부터 보여 준다 (12/31)
              if (key === 'games')
                setGamePick(
                  predictions.some((p) => p.status === 'open' && p.closed && p.sourceAnswer != null)
                    ? 'toSettle'
                    : 'running',
                );
            }}
            /* 12/31: 버튼을 시원시원하게 (두 번째로 더 키움) */
            className={`rounded-2xl px-7 py-4 text-[19px] font-bold ${
              tab === key ? 'bg-[#9cc4ee] text-[#0f1d30]' : 'bg-nl-elev text-nl-muted'
            }`}
          >
            {text}
            {key === 'gifts' && gifts.filter((g) => g.status === 'pending').length > 0 && (
              <span className="ml-2 rounded-full bg-rose-500 px-2.5 py-0.5 text-[15px] text-white">
                {gifts.filter((g) => g.status === 'pending').length}
              </span>
            )}
            {key === 'games' && predictions.length > 0 && (
              <span className={`ml-2 text-[17px] ${tab === key ? 'text-[#0f1d30]' : 'text-nl-muted'}`}>
                {predictions.length}
              </span>
            )}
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
      {tab === 'settings' && settleBot && (
        <div
          className={`rounded-2xl px-4 py-3 text-[13px] ring-1 ${
            settleBot.ready
              ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30'
              : 'bg-amber-500/10 text-amber-300 ring-amber-500/30'
          }`}
        >
          {settleBot.ready ? (
            <>
              🤖 정산 봇 준비됨 — 마감 5분 전에 <b>@ohtesik</b> 님에게 예감을 보내고, 거기서 누른
              대로 정산됩니다.
            </>
          ) : (
            <>🤖 정산 봇: {settleBot.reason}</>
          )}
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
                {settings.enabled ? '켜짐 — 회원에게 달이 보입니다' : '꺼짐'}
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
              <span className={label}>하루에 주는 달</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.dailyStars}
                onBlur={(e) => void patch({ dailyStars: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>가입 축하 달 (0이면 안 줌)</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.signupStars}
                onBlur={(e) => void patch({ signupStars: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>채널 입장 시 주는 달 (한 번만, 0이면 안 줌)</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.channelJoinStars}
                onBlur={(e) => void patch({ channelJoinStars: Number(e.target.value) })}
              />
              <p className="mt-1 text-[11.5px] text-nl-muted">
                공지 채널(@telelink119)에 들어와 있는 회원에게 처음 한 번 줍니다
              </p>
            </div>
            <div>
              <span className={label}>한 번에 걸 수 있는 달 — 최소</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.betMin}
                onBlur={(e) => void patch({ betMin: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>한 번에 걸 수 있는 달 — 최대</span>
              <input
                type="number"
                className={input}
                defaultValue={settings.betMax}
                onBlur={(e) => void patch({ betMax: Number(e.target.value) })}
              />
            </div>
            <div>
              <span className={label}>선물 신청이 열리는 달</span>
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

      {tab === 'drafts' && (
        <>
          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold text-nl-text">가져온 예감 거리</h2>
                <p className="mt-1 text-[12.5px] text-nl-muted">
                  한국 관련 문제를 하루 두 번(09:25·21:25) 받아 둡니다. 회원 화면에는 안 나가고,
                  여기서 <b>우리 말로 고쳐 올려야</b> 예감이 됩니다.
                  <br />
                  제목은 <b>자동 번역</b>이라 숫자·이름이 틀릴 수 있습니다. 올리기 전에 원문과
                  견줘 봐 주세요.
                </p>
              </div>
              <button
                type="button"
                className={btn}
                disabled={draftBusy}
                onClick={() => {
                  setDraftBusy(true);
                  void refreshStarDrafts()
                    .then(async (r) => {
                      setDrafts(await listStarDrafts('new'));
                      showToast(`새로 ${r.added}개 · 대기 ${r.total}개`);
                    })
                    .catch(() => showToast('가져오지 못했어요'))
                    .finally(() => setDraftBusy(false));
                }}
              >
                지금 가져오기
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {drafts.map((d) => {
              const editing = draftEdit?.id === d.id;
              // 12/30: 대기함에 있는 사이 마감 시각이 지난 것은 올리지 못하게 막는다
              const expired = Boolean(d.closesAt && new Date(d.closesAt).getTime() <= Date.now());
              return (
                <div key={d.id} className={`${card} ${expired ? 'opacity-60' : ''}`}>
                  {expired && (
                    <p className="mb-1 text-[11.5px] font-bold text-amber-400">
                      마감 시각이 지났어요 — 올릴 수 없습니다
                    </p>
                  )}
                  <p className="text-[14.5px] font-bold text-nl-text">{d.question}</p>
                  {d.translated && (
                    <p className="mt-0.5 text-[11.5px] text-nl-muted">
                      원문: {d.questionEn}
                    </p>
                  )}
                  <p className="mt-1 text-[12px] text-nl-muted">
                    {d.options.map((o, i) => `${o} ${Math.round((d.prices[i] ?? 0) * 100)}%`).join(' · ')}
                    {d.closesAt && ` · 마감 ${new Date(d.closesAt).toLocaleString('ko-KR', { hour12: false })}`}
                  </p>
                  <a
                    href={d.link}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[11.5px] text-[#9cc4ee] underline"
                  >
                    원문 보기
                  </a>

                  {!editing ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        className={btn}
                        disabled={expired}
                        onClick={() =>
                          setDraftEdit({
                            id: d.id,
                            question: d.question,
                            options: d.options.length >= 2 ? [...d.options] : ['예', '아니오'],
                            closesAt: d.closesAt ? toLocalInput(new Date(d.closesAt)) : '',
                          })
                        }
                      >
                        우리 말로 고쳐 올리기
                      </button>
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={() =>
                          void hideStarDraft(d.id)
                            .then(async () => setDrafts(await listStarDrafts('new')))
                            .catch(() => showToast('숨기지 못했어요'))
                        }
                      >
                        숨기기
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      <div>
                        <span className={label}>질문 (한글로)</span>
                        <input
                          className={input}
                          value={draftEdit.question}
                          onChange={(e) =>
                            setDraftEdit({ ...draftEdit, question: e.target.value })
                          }
                        />
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {draftEdit.options.map((o, i) => (
                          <div key={i}>
                            <span className={label}>보기 {i + 1}</span>
                            <input
                              className={input}
                              value={o}
                              onChange={(e) => {
                                const next = [...draftEdit.options];
                                next[i] = e.target.value;
                                setDraftEdit({ ...draftEdit, options: next });
                              }}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <span className={label}>마감 날짜</span>
                          <input
                            type="date"
                            className={input}
                            value={draftEdit.closesAt.slice(0, 10)}
                            onChange={(e) =>
                              setDraftEdit({
                                ...draftEdit,
                                closesAt: `${e.target.value}T${draftEdit.closesAt.slice(11) || '00:00'}`,
                              })
                            }
                          />
                        </div>
                        <div>
                          <span className={label}>마감 시각 (24시간)</span>
                          <HourMinutePicker
                            className={input}
                            value={draftEdit.closesAt.slice(11) || '00:00'}
                            onChange={(next) =>
                              setDraftEdit({
                                ...draftEdit,
                                closesAt: `${draftEdit.closesAt.slice(0, 10) || toLocalInput(new Date()).slice(0, 10)}T${next}`,
                              })
                            }
                          />
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          className={btn}
                          disabled={
                            !draftEdit.question.trim() ||
                            draftEdit.options.some((o) => !o.trim()) ||
                            draftEdit.closesAt.length < 16
                          }
                          onClick={() =>
                            void publishStarDraft(draftEdit.id, {
                              question: draftEdit.question,
                              options: draftEdit.options,
                              closesAt: new Date(draftEdit.closesAt).toISOString(),
                            })
                              .then(async () => {
                                setDraftEdit(null);
                                setDrafts(await listStarDrafts('new'));
                                setPredictions(await listAdminPredictions());
                                showToast('예감으로 올렸어요');
                              })
                              .catch(() => showToast('올리지 못했어요'))
                          }
                        >
                          예감으로 올리기
                        </button>
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => setDraftEdit(null)}
                        >
                          그만두기
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {!drafts.length && (
              <p className="py-8 text-center text-[13px] text-nl-muted">
                대기 중인 문제가 없어요. [지금 가져오기]를 눌러 보세요.
              </p>
            )}
          </div>
        </>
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
              <div className="sm:col-span-2">
                <span className={label}>보기 (2~6개)</span>
                <div className="mt-1 space-y-1.5">
                  {form.options.map((value, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <span className="w-12 shrink-0 text-[12.5px] font-bold text-nl-muted">
                        보기 {i + 1}
                      </span>
                      <input
                        className="min-w-0 flex-1 rounded-lg border border-nl-line bg-nl-elev px-3 py-2 text-[14px] text-nl-text outline-none"
                        placeholder={i === 0 ? '온다' : i === 1 ? '안 온다' : '보기 내용'}
                        value={value}
                        onChange={(e) => {
                          const next = [...form.options];
                          next[i] = e.target.value;
                          setForm({ ...form, options: next });
                        }}
                      />
                      {form.options.length > 2 && (
                        <button
                          type="button"
                          className="shrink-0 rounded-lg border border-nl-line px-2.5 py-2 text-[13px] font-bold text-nl-muted"
                          onClick={() =>
                            setForm({ ...form, options: form.options.filter((_, j) => j !== i) })
                          }
                        >
                          빼기
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {form.options.length < 6 && (
                  <button
                    type="button"
                    className={`${btnGhost} mt-2`}
                    onClick={() => setForm({ ...form, options: [...form.options, ''] })}
                  >
                    + 보기 추가
                  </button>
                )}
              </div>
              <div>
                <span className={label}>마감 날짜</span>
                <input
                  type="date"
                  className={input}
                  value={form.closesAt.slice(0, 10)}
                  onChange={(e) =>
                    setForm({ ...form, closesAt: `${e.target.value}T${form.closesAt.slice(11) || '00:00'}` })
                  }
                />
              </div>
              <div>
                <span className={label}>마감 시각 (24시간)</span>
                <HourMinutePicker
                  className={input}
                  value={form.closesAt.slice(11) || '00:00'}
                  onChange={(next) =>
                    setForm({
                      ...form,
                      closesAt: `${form.closesAt.slice(0, 10) || toLocalInput(new Date()).slice(0, 10)}T${next}`,
                    })
                  }
                />
              </div>
              <p className="sm:col-span-2 text-[13px] text-nl-text">
                {form.closesAt.length >= 16
                  ? `마감: ${new Date(form.closesAt).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
                  : '마감 날짜와 시각을 골라 주세요'}
              </p>
            </div>
            {missing.length > 0 && (
              <p className="mt-2 text-[12.5px] font-bold text-rose-400">
                아직 안 넣은 것: {missing.join(' · ')}
              </p>
            )}
            <button type="button" className={`${btn} mt-3 disabled:opacity-40`} disabled={missing.length > 0} onClick={() => void addPrediction()}>
              올리기
            </button>
          </div>
        </>
      )}

      {/* 12/31: 올린 예감 목록은 '예감 게임' 탭으로 따로 (사장님 지시) */}
      {tab === 'games' && (
        <>
          {/* 12/31 사장님: 다섯 칸을 버튼으로 두고, 누른 칸만 보여 준다 */}
          <div className="flex flex-wrap gap-2">
            {gameGroups.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setGamePick(g.key)}
                className={`rounded-xl px-5 py-3 text-[15px] font-bold ${
                  gamePick === g.key
                    ? 'bg-[#9cc4ee] text-[#0f1d30]'
                    : g.items.length
                      ? 'bg-nl-elev text-nl-text'
                      : 'bg-nl-elev text-nl-muted'
                }`}
              >
                {g.key === 'toSettle' && '🔔 '}
                {g.title}
                <span className={`ml-2 ${gamePick === g.key ? 'text-[#0f1d30]' : 'text-nl-muted'}`}>
                  {g.items.length}
                </span>
              </button>
            ))}
          </div>

          {gameGroups
            .filter((g) => g.key === gamePick)
            .map((g) => (
              <div key={g.key} className="space-y-2">
                {g.hint && g.items.length > 0 && (
                  <p className="text-[12.5px] text-[#ffd98a]">{g.hint}</p>
                )}
                {g.items.map((p) => gameCard(p))}
                {g.items.length === 0 && (
                  <p className="py-8 text-center text-[13px] text-nl-muted">
                    {g.title} 에 들어 있는 예감이 없어요
                  </p>
                )}
              </div>
            ))}
        </>
      )}

      {tab === 'members' && (
        <>
          <div className={card}>
            <h2 className="text-[15px] font-bold text-nl-text">회원에게 달 주기 / 거두기</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div>
                <span className={label}>회원 — 숫자 ID 또는 @아이디</span>
                <input
                  className={input}
                  placeholder="8969094328 또는 @Kplay33"
                  value={grant.telegramId}
                  onChange={(e) => setGrant({ ...grant, telegramId: e.target.value })}
                />
              </div>
              <div>
                <span className={label}>달 개수 (거둘 땐 -3 처럼)</span>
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
                void grantStars(grant.telegramId.trim(), Number(grant.amount), grant.memo)
                  .then(async () => {
                    setMembers(await listStarMembers(q));
                    showToast('처리했어요');
                  })
                  .catch((err: { response?: { data?: { message?: string } } }) =>
                    showToast(err?.response?.data?.message ?? '처리하지 못했어요'),
                  )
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
                    className="inline-flex shrink-0 items-center gap-1 text-[15px] font-extrabold text-[#ffd98a]"
                    onClick={() => setGrant({ ...grant, telegramId: String(m.telegramId) })}
                  >
                    <MoonIcon size={14} /> {m.balance}
                  </button>
                </div>
              ))}
              {!members.length && (
                <p className="py-6 text-center text-[13px] text-nl-muted">아직 달을 가진 회원이 없어요</p>
              )}
            </div>
          </div>
        </>
      )}

      {betsFor && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={() => setBetsFor(null)}>
          <div
            className="h-full w-full max-w-md overflow-y-auto border-l border-nl-line bg-nl-bg p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-extrabold text-nl-text">달을 건 회원</h2>
                <p className="mt-0.5 text-[12.5px] text-nl-muted">{betsFor.question}</p>
              </div>
              <button type="button" className={btnGhost} onClick={() => setBetsFor(null)}>
                닫기
              </button>
            </div>

            <div className="mt-3 space-y-1.5">
              {betsFor.items.map((b) => (
                <div key={`${b.telegramId}-${b.at}`} className="rounded-lg bg-nl-card px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="min-w-0 truncate text-[13.5px] font-bold text-nl-text">
                      {b.name ?? '이름 없음'}{' '}
                      {b.username && <span className="text-nl-muted">@{b.username}</span>}
                    </p>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[14px] font-extrabold text-[#ffd98a]">
                      <MoonIcon size={14} /> {b.amount}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-nl-muted">
                    고른 보기 <b className="text-nl-text">{betsFor.options[b.side] ?? '-'}</b>
                    {betsFor.answer != null && (
                      <>
                        {' · '}
                        {b.side === betsFor.answer ? (
                          <span className="font-bold text-emerald-400">맞힘 {b.payout ?? 0}개</span>
                        ) : (
                          <span className="text-rose-400">못 맞힘</span>
                        )}
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-nl-muted">
                    ID {b.telegramId} · 지금 {b.balanceNow}개 · 지갑{' '}
                    {b.isRegistered ? '연결' : '없음'} · 건 시각{' '}
                    {new Date(b.at).toLocaleString('ko-KR', { hour12: false })}
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => {
                        setGrant({ ...grant, telegramId: String(b.telegramId) });
                        setTab('members');
                        setBetsFor(null);
                      }}
                    >
                      이 회원에게 달 주기
                    </button>
                  </div>
                </div>
              ))}
              {!betsFor.items.length && (
                <p className="py-10 text-center text-[13px] text-nl-muted">아직 달을 건 회원이 없어요</p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'gifts' && (
        <div className={card}>
          <h2 className="text-[15px] font-bold text-nl-text">선물 신청</h2>
          <p className="mt-1 text-[12px] text-nl-muted">
            선물은 사장님이 직접 주시면 됩니다. "처리함"을 누르면 그 회원의 달에서 기준 개수만큼 빠집니다.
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
                      ID {g.telegramId} · 신청 때 {g.starsAtRequest}개 · 지금 {g.balanceNow}개 ·{' '}
                      {new Date(g.at).toLocaleString('ko-KR', { hour12: false })}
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
      {/* 12/31: 정산 장부 — 우리가 회수한 달과 보탠 달 */}
      {tab === 'collected' && (
        <div className={card}>
          <h2 className="text-[15px] font-bold text-nl-text">정산 장부</h2>
          <p className="mt-1 text-[12.5px] text-nl-muted">
            맞힌 사람은 모두 최소 1개를 받습니다. 진 쪽 달로 모자라면 우리가 보태고, 남으면 회수합니다.
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-nl-elev px-4 py-3">
              <p className="text-[12px] text-nl-muted">회수한 달</p>
              <p className="mt-1 text-[18px] font-extrabold text-[#ffd98a]">
                +{collected?.collected ?? 0}
              </p>
            </div>
            <div className="rounded-2xl bg-nl-elev px-4 py-3">
              <p className="text-[12px] text-nl-muted">우리가 보탠 달</p>
              <p className="mt-1 text-[18px] font-extrabold text-rose-400">
                -{collected?.paid ?? 0}
              </p>
            </div>
            <div className="rounded-2xl bg-nl-elev px-4 py-3">
              <p className="text-[12px] text-nl-muted">남은 셈</p>
              <p
                className={`mt-1 text-[18px] font-extrabold ${
                  (collected?.net ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {(collected?.net ?? 0) >= 0 ? '+' : ''}
                {collected?.net ?? 0}
              </p>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            {(collected?.items ?? []).map((row) => (
              <div key={row.id} className="rounded-2xl bg-nl-elev px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-nl-text">{row.question}</p>
                    <p className="mt-1 text-[12px] text-nl-muted">
                      정답 {row.answer ?? '-'} ·{' '}
                      {row.at ? new Date(row.at).toLocaleString('ko-KR', { hour12: false }) : '-'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {row.collected > 0 && (
                      <p className="text-[15px] font-extrabold text-[#ffd98a]">+{row.collected}</p>
                    )}
                    {row.paid > 0 && (
                      <p className="text-[15px] font-extrabold text-rose-400">-{row.paid}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {collected && collected.items.length === 0 && (
              <p className="py-8 text-center text-[13px] text-nl-muted">아직 오간 달이 없어요</p>
            )}
          </div>
        </div>
      )}

    </div>
  );
}

export default AdminStarsPage;

/**
 * 마감 시각 고르개 (12/31 사장님: 오전·오후 말고 24시간으로).
 * 브라우저 time 칸은 기기 언어를 따라 오전/오후로 나와서, 시·분을 직접 고르게 한다.
 */
function HourMinutePicker({
  value,
  onChange,
  className,
}: {
  /** "HH:MM" */
  value: string;
  onChange: (next: string) => void;
  className: string;
}) {
  const [h, m] = (value || '00:00').split(':');
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <div className="flex items-center gap-1.5">
      <select className={className} value={h ?? '00'} onChange={(e) => onChange(`${e.target.value}:${m ?? '00'}`)}>
        {Array.from({ length: 24 }, (_, i) => two(i)).map((x) => (
          <option key={x} value={x}>
            {x}시
          </option>
        ))}
      </select>
      <select className={className} value={m ?? '00'} onChange={(e) => onChange(`${h ?? '00'}:${e.target.value}`)}>
        {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '59'].map((x) => (
          <option key={x} value={x}>
            {x}분
          </option>
        ))}
      </select>
    </div>
  );
}
