import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStars, refreshStars, setStars } from '../utils/starStore';
import { MoonIcon } from '../components/MoonIcon';
import { requestStarGift } from '../api/stars';
import { toastMessage } from '../providers/ToastProvider';
import { UmbraPageSky } from '../components/UmbraSky';
import { CloseLabel } from '../components/CloseLabel';
import { useNavigate } from 'react-router-dom';
import { closeSideDrawer, openSideDrawer, useInSideDrawer } from '../utils/sideDrawer';
import { getMySubmissions } from '../api/channels';
import { getRewardPolicy } from '../api/rewards';
import { CategoryBadge } from '../components/CategoryBadge';
import { RewardApprovedModal } from '../components/RewardApprovedModal';
import { TelegramOfficialLoginButton } from '../components/TelegramOfficialLoginButton';
import { useCategories } from '../hooks/useCategories';
import { useAuth } from '../providers/AuthProvider';
import { useToast } from '../providers/ToastProvider';
import { notifyUser, useTelegram } from '../hooks/useTelegram';
import type { Channel } from '../types/channel';
import { getApiErrorMessage } from '../utils/apiError';
import { linkTypeBadgeClass, linkTypeLabel, submissionStatusLabel } from '../utils/linkType';
import { hasSeenRewardNotice, markRewardNoticeSeen } from '../utils/seenRewardNotices';

const TELEGRAM_BOT_USERNAME =
  (import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined)?.trim() ||
  'telllink_bot';


function hasPayout(item: Channel) {
  return (
    (item.rewardTonAmount != null && item.rewardTonAmount > 0) ||
    (item.rewardStarsAmount != null && item.rewardStarsAmount > 0)
  );
}

function getCategoryMeta(
  categories: { id: string; label: string; emoji: string; iconUrl: string | null }[],
  categoryName: string,
) {
  const found = categories.find((item) => item.id === categoryName);
  return {
    label: found?.label ?? categoryName,
    emoji: found?.emoji ?? '📁',
    iconUrl: found?.iconUrl ?? null,
  };
}

export function MyPage() {
  const { webApp, isLocalBrowser } = useTelegram();
  const { user: authUser, status: authStatus, loginWithWidget, loginWithInitData, logout } =
    useAuth();
  const { confirm } = useToast();
  const navigate = useNavigate();
  const inDrawer = useInSideDrawer();
  // 달 (12/28, umbra 시험)
  const stars = useStars();
  const [giftBusy, setGiftBusy] = useState(false);
  useEffect(() => {
    if (authStatus === 'authenticated') void refreshStars();
  }, [authStatus]);
  const askGift = async () => {
    if (giftBusy) return;
    setGiftBusy(true);
    try {
      setStars(await requestStarGift());
      toastMessage('선물 신청이 들어갔어요. 확인 후 연락드릴게요');
    } catch (err) {
      toastMessage(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          '신청하지 못했어요',
      );
    } finally {
      setGiftBusy(false);
    }
  };

  /** 메뉴 목록에서 펼친 칸 */
  const [openSection, setOpenSection] = useState<'rewards' | 'submissions' | null>(null);
  /** 어드민 보상 설정이 꺼져 있으면(지갑 불필요) 지갑 표시·지갑 연결 메뉴를 숨긴다 */
  const [walletEnabled, setWalletEnabled] = useState(false);
  /** 어드민 [제보 보상]이 꺼져 있으면 "받은 보상 내역" 칸을 숨긴다 (12/14). 받기 전엔 숨김 */
  const [rewardsOn, setRewardsOn] = useState(false);
  useEffect(() => {
    let alive = true;
    getRewardPolicy()
      .then((policy) => {
        if (!alive) return;
        setWalletEnabled(policy.requireWallet);
        setRewardsOn(policy.rewardsEnabled);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const notify = (message: string) => notifyUser(webApp, isLocalBrowser, message);

  const [submissions, setSubmissions] = useState<Channel[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(true);
  const [rewardNotice, setRewardNotice] = useState<Channel | null>(null);
  const { searchCategories } = useCategories();

  const profile = authUser;
  const isLoggedIn = authStatus === 'authenticated' && Boolean(profile);

  const rewardSummary = useMemo(() => {
    const rewarded = submissions.filter(hasPayout).sort((a, b) => {
      const at = a.rewardPaidAt ? new Date(a.rewardPaidAt).getTime() : 0;
      const bt = b.rewardPaidAt ? new Date(b.rewardPaidAt).getTime() : 0;
      return bt - at;
    });

    const totalTon = rewarded.reduce((sum, item) => sum + (item.rewardTonAmount ?? 0), 0);
    const totalUsd = rewarded.reduce((sum, item) => sum + (item.rewardUsdAmount ?? 0), 0);
    const totalStars = rewarded.reduce((sum, item) => sum + (item.rewardStarsAmount ?? 0), 0);

    return { rewarded, totalTon, totalUsd, totalStars, count: rewarded.length };
  }, [submissions]);

  /** 보상 지급된 건은 "받은 보상 내역"에만 두고 제보 목록에서는 제외 */
  const pendingSubmissions = useMemo(
    () => submissions.filter((item) => !hasPayout(item)),
    [submissions],
  );

  useEffect(() => {
    if (!isLoggedIn) {
      setSubmissions([]);
      setSubmissionsLoading(false);
      setRewardNotice(null);
      return;
    }

    const pickRewardNotice = (items: Channel[]) => {
      const pending = items.filter(
        (item) =>
          item.status === 'active' &&
          item.rewardTonAmount != null &&
          item.rewardTonAmount > 0 &&
          !hasSeenRewardNotice(item.id),
      );
      setRewardNotice(pending[0] ?? null);
    };

    const loadSubmissions = (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setSubmissionsLoading(true);
      getMySubmissions()
        .then((items) => {
          setSubmissions(items);
          pickRewardNotice(items);
        })
        .catch(() => {
          if (!opts?.silent) {
            setSubmissions([]);
            setRewardNotice(null);
          }
        })
        .finally(() => {
          if (!opts?.silent) setSubmissionsLoading(false);
        });
    };

    loadSubmissions();

    const onVisible = () => {
      if (document.visibilityState === 'visible') loadSubmissions({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isLoggedIn]);

  const dismissRewardNotice = () => {
    if (!rewardNotice) return;
    markRewardNoticeSeen(rewardNotice.id);
    const next = submissions.find(
      (item) =>
        item.id !== rewardNotice.id &&
        item.status === 'active' &&
        item.rewardTonAmount != null &&
        item.rewardTonAmount > 0 &&
        !hasSeenRewardNotice(item.id),
    );
    setRewardNotice(next ?? null);
  };


  const handleOfficialLogin = async (user: {
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
    auth_date: number;
    hash: string;
  }) => {
    try {
      await loginWithWidget(user);
      notify('Telegram 로그인되었습니다.');
    } catch (error) {
      notify(getApiErrorMessage(error, 'Telegram 로그인에 실패했습니다.'));
    }
  };

  const handleMiniAppLogin = async () => {
    try {
      await loginWithInitData();
      notify('Telegram 로그인되었습니다.');
    } catch (error) {
      notify(getApiErrorMessage(error, '미니앱 로그인에 실패했습니다.'));
    }
  };

  const handleLogout = async () => {
    const ok = await confirm('로그아웃할까요?');
    if (!ok) return;
    logout();
    setSubmissions([]);
    notify('로그아웃되었습니다.');
  };

  const toggleSection = (key: 'rewards' | 'submissions') =>
    setOpenSection((prev) => (prev === key ? null : key));
  // 제휴문의: 앱 안 제휴문의 화면으로 (12/13)
  // 제휴문의: 같은 판 안에서 다음 장으로 (‹ 내정보 로 돌아옴, 12/14)
  const openAdInquiry = () =>
    inDrawer ? openSideDrawer('ad-inquiry', { from: 'my' }) : navigate('/ad-inquiry');
  const walletShort = profile?.tonWalletAddress
    ? `${profile.tonWalletAddress.slice(0, 6)}…${profile.tonWalletAddress.slice(-4)}`
    : null;

  return (
    <div className="relative isolate flex min-h-[calc(100dvh-68px)] flex-col bg-nl-bg pb-6">
      <UmbraPageSky />
      {rewardNotice && <RewardApprovedModal item={rewardNotice} onClose={dismissRewardNotice} />}

      {/* 12/29: 구름 위라 글이 묻히지 않게 어두운 막 */}
      <header
        className="relative flex h-[52px] items-center justify-between px-4"
        style={{
          background:
            'linear-gradient(rgba(8,14,24,.82) 10%, rgba(8,14,24,.6) 70%, rgba(8,14,24,0))',
        }}
      >
        <h1 className="text-[20px] font-black text-white drop-shadow-[0_2px_8px_rgba(6,12,24,0.9)]">MY</h1>
        {isLoggedIn && (
          <button
            type="button"
            onClick={handleLogout}
            className="h-8 rounded-lg px-3 text-[13px] font-medium text-nl-muted"
          >
            로그아웃
          </button>
        )}
      </header>

      {!isLoggedIn && authStatus !== 'loading' && isLocalBrowser && (
        <section className="px-4 pt-1.5">
          <TelegramOfficialLoginButton
            botUsername={TELEGRAM_BOT_USERNAME}
            onAuth={handleOfficialLogin}
            onError={(message) => notify(message)}
          />
        </section>
      )}

      {!isLoggedIn && authStatus !== 'loading' && !isLocalBrowser && (
        <section className="mx-4 mt-1.5 rounded-[20px] bg-nl-card p-5">
          <p className="text-[16px] font-bold text-nl-text">텔레그램으로 로그인</p>
          <p className="mt-1 text-[13px] text-nl-muted">즐겨찾기·제보·보상 내역을 쓰려면 로그인해 주세요.</p>
          <button
            type="button"
            onClick={() => void handleMiniAppLogin()}
            className="mt-4 w-full rounded-xl bg-[#9cc4ee] py-3 text-[14px] font-bold text-[#0f1d30]"
          >
            텔레그램으로 로그인하기
          </button>
        </section>
      )}

      {/* 12/29: 사장님 요청으로 닉네임 칸(프로필 줄)은 통째로 뺌 */}

      {/* 달 (12/28, umbra 시험) — 선물 신청 */}
      {isLoggedIn && stars?.enabled && (
        <section className="mx-4 mt-3 rounded-[20px] bg-nl-card p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[15px] font-bold text-nl-text">내 달</p>
              <p className="mt-0.5 text-[12.5px] text-nl-muted">
                매일 들어오면 {stars.dailyStars}개씩 쌓여요
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[24px] font-extrabold text-[#ffd98a]">
              <MoonIcon size={22} /> {stars.balance}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-nl-elev">
            <div
              className="h-full rounded-full bg-[#ffd98a]"
              style={{
                width: `${Math.min(100, Math.round((stars.balance / Math.max(1, stars.giftThreshold)) * 100))}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-[12px] text-nl-muted">
            {/* 12/31: 기준 개수가 넘으면 신청할 수 있고, 선물을 받으면 그만큼 빠진다 */}
            {stars.balance < stars.giftThreshold
              ? `선물 신청까지 ${stars.giftThreshold - stars.balance}개 남았어요`
              : `달 ${stars.giftThreshold}개로 선물을 신청할 수 있어요`}
          </p>
          <button
            type="button"
            disabled={!stars.canRequestGift || giftBusy}
            onClick={() => void askGift()}
            className="mt-3 w-full rounded-xl bg-[#ffd98a] py-3 text-[14px] font-bold text-[#2a2415] disabled:bg-nl-elev disabled:text-nl-muted"
          >
            {stars.giftRequested ? '신청 완료 — 확인 중이에요' : '선물 주세요'}
          </button>
        </section>
      )}

      {/* 제휴문의: 눈에 띄는 파란 테두리 카드 */}
      <button
        type="button"
        onClick={openAdInquiry}
        className="relative mx-4 mt-3 overflow-hidden rounded-[20px] bg-[#17132b] px-[18px] pt-[18px] pb-4 text-left"
      >
        <span className="inline-block rounded-md bg-[#9cc4ee] px-2 py-0.5 text-[11px] font-black text-[#0f1d30]">제휴</span>
        <span className="mt-2.5 block text-[19px] font-black tracking-[-0.3px] text-white">
          내 채널을 홈 맨 위에 노출하세요
        </span>
        <span className="mt-1 block text-[13px] text-[#c9bff5]">홈 배너 · 카테고리 상단 제휴 상담</span>
        <span className="mt-3.5 inline-flex items-center gap-1.5 rounded-[10px] bg-[#9cc4ee] px-3.5 py-2 text-[14px] font-bold text-[#0f1d30]">
          <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="currentColor" aria-hidden>
            <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
          </svg>
          제휴문의
        </span>
        <svg
          viewBox="0 0 24 24"
          className="pointer-events-none absolute -right-3.5 -bottom-4 h-[120px] w-[120px] text-[#9cc4ee] opacity-35"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      </button>

      {isLoggedIn && (
        <nav aria-label="내 메뉴" className="mx-4 mt-[18px] overflow-hidden rounded-[18px] bg-nl-card">
          {rewardsOn && (
            <>
          <MenuRow
            icon={<RewardIcon />}
            label="받은 보상 내역"
            value={submissionsLoading ? '…' : `${rewardSummary.count}건`}
            open={openSection === 'rewards'}
            onClick={() => toggleSection('rewards')}
          />
          {openSection === 'rewards' && (
            <div className="border-t border-nl-line px-4 py-3">
              {rewardSummary.count === 0 ? (
                <p className="py-2 text-[13px] text-nl-muted">아직 받은 보상이 없어요. 제보가 승인되면 여기에 쌓여요.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-nl-elev px-3 py-2.5">
                      <p className="text-[11px] text-nl-muted">총 지급 건수</p>
                      <p className="mt-0.5 text-[16px] font-bold text-nl-text">{rewardSummary.count}건</p>
                    </div>
                    <div className="rounded-xl bg-nl-elev px-3 py-2.5">
                      <p className="text-[11px] text-nl-muted">총 TON/Gram</p>
                      <p className="mt-0.5 text-[16px] font-bold text-emerald-400">
                        {rewardSummary.totalTon.toLocaleString('ko-KR')}
                      </p>
                    </div>
                  </div>
                  {rewardSummary.totalStars > 0 && (
                    <p className="mt-2 text-[12px] text-nl-muted">Stars {rewardSummary.totalStars.toLocaleString('ko-KR')}</p>
                  )}
                  {rewardSummary.totalUsd > 0 && (
                    <p className="mt-1 text-[12px] text-nl-muted">지급 시점 기준 합계 약 ${rewardSummary.totalUsd.toFixed(2)}</p>
                  )}
                  <ul className="mt-2 divide-y divide-nl-line">
                    {rewardSummary.rewarded.map((item) => (
                      <li key={item.id} className="py-2.5">
                        <p className="truncate text-[14px] font-medium text-nl-text">{item.title}</p>
                        <p className="mt-0.5 text-[12px] font-semibold text-emerald-400">
                          {item.rewardTonAmount != null && item.rewardTonAmount > 0 && (
                            <>
                              TON/Gram {item.rewardTonAmount.toLocaleString('ko-KR')}개
                              {item.rewardUsdAmount != null && item.rewardUsdAmount > 0 && (
                                <span className="ml-1 font-normal text-nl-muted">· ${item.rewardUsdAmount.toFixed(2)}</span>
                              )}
                            </>
                          )}
                          {item.rewardStarsAmount != null && item.rewardStarsAmount > 0 && (
                            <span className={item.rewardTonAmount ? ' ml-1' : ''}>
                              Stars {item.rewardStarsAmount.toLocaleString('ko-KR')}
                            </span>
                          )}
                        </p>
                        {item.rewardPaidAt && (
                          <p className="mt-0.5 text-[11px] text-nl-muted">
                            {new Date(item.rewardPaidAt).toLocaleString('ko-KR', {
                              year: 'numeric',
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

            </>
          )}
          {/* 12/31: 아래 메뉴의 제보하기를 여기로 옮겼다. 글씨를 누르면 제보 화면, 숫자를 누르면 내 제보 내역 */}
          <MenuRow
            icon={<SubmitIcon />}
            label="제보하기"
            value={submissionsLoading ? '…' : `${submissions.length}건`}
            open={openSection === 'submissions'}
            onClick={() =>
              inDrawer ? openSideDrawer('submit', { from: 'my' }) : navigate('/submit')
            }
            onValueClick={() => toggleSection('submissions')}
            divider={rewardsOn}
          />
          {openSection === 'submissions' && (
            <div className="border-t border-nl-line px-4 py-3">
              {pendingSubmissions.length === 0 ? (
                <div className="py-2">
                  <p className="text-[13px] text-nl-muted">
                    {submissions.length === 0 ? '아직 제보한 항목이 없어요.' : '보상 대기 중인 제보가 없어요.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => openSideDrawer('submit')}
                    className="mt-2.5 rounded-[10px] px-3.5 py-2 text-[13px] font-bold text-nl-text"
                  >
                    제보하러 가기
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-nl-line">
                  {pendingSubmissions.map((item) => {
                    const categoryMeta = getCategoryMeta(searchCategories, item.category);
                    return (
                      <li key={item.id} className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CategoryBadge name={categoryMeta.label} emoji={categoryMeta.emoji} iconUrl={categoryMeta.iconUrl} />
                          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${linkTypeBadgeClass(item.linkType)}`}>
                            {linkTypeLabel(item.linkType)}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                              item.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : item.status === 'rejected'
                                  ? 'bg-red-500/15 text-red-400'
                                  : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {submissionStatusLabel(item.status)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[14px] font-medium text-nl-text">{item.title}</p>
                        <SubmissionSteps status={item.status} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {walletEnabled && (
            <MenuRow
              icon={<WalletIcon />}
              label="지갑 연결"
              value={walletShort ? `${walletShort} · TON/Gram` : '제보에서 연결'}
              onClick={() => openSideDrawer('submit', { requireWallet: !walletShort })}
              divider
            />
          )}
        </nav>
      )}

      {/* 옆 판으로 열리니 맨 아래 [닫기] (개인정보 처리방침 자리, 12/14) */}
      <div className="mx-4 mt-6">
        <button
          type="button"
          onClick={() => (inDrawer ? closeSideDrawer() : navigate('/'))}
          className="h-12 w-full rounded-2xl bg-nl-card text-[15px] font-bold text-nl-text active:scale-[0.99]"
        >
          <CloseLabel />
        </button>
      </div>
    </div>
  );
}

/** 제보 진행 3단계: 지금 단계만 파란색 (제보하기 → 관리자 확인 중 → 노출) */
function SubmissionSteps({ status }: { status: 'pending' | 'active' | 'rejected' }) {
  if (status === 'rejected') {
    return <p className="mt-1.5 text-[12px] font-semibold text-red-400">관리자 확인 결과 노출되지 않았어요</p>;
  }
  const current = status === 'active' ? 2 : 1;
  const steps = ['제보하기', '관리자 확인', '노출'];
  return (
    <ol className="mt-2 flex items-center gap-1.5" aria-label="진행 상태">
      {steps.map((label, i) => {
        const on = i === current;
        return (
          <li key={label} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden className="h-px w-3 bg-nl-line" />}
            <span
              aria-current={on ? 'step' : undefined}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                on ? 'bg-[#9cc4ee] text-[#0f1d30]' : 'bg-nl-elev text-nl-muted'
              }`}
            >
              <span>{i + 1}</span>
              <span>{on && i === 1 ? '관리자 확인 중' : label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function MenuRow({
  icon,
  label,
  value,
  open,
  onClick,
  onValueClick,
  divider = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  open?: boolean;
  onClick: () => void;
  /** 12/31: 오른쪽 숫자를 따로 누를 수 있게 (제보하기 / 내 제보 내역) */
  onValueClick?: () => void;
  divider?: boolean;
}) {
  if (onValueClick)
    return (
      <div
        className={`flex w-full items-center gap-3 px-4 ${divider ? 'border-t border-nl-line' : ''}`}
      >
        <button
          type="button"
          onClick={onClick}
          className="flex flex-1 items-center gap-3 py-[15px] text-left"
        >
          <span className="text-nl-text">{icon}</span>
          <span className="flex-1 text-[15px] text-nl-text">{label}</span>
        </button>
        <button
          type="button"
          onClick={onValueClick}
          aria-expanded={open}
          aria-label={`내 제보 내역 ${value}`}
          className="flex items-center gap-1.5 py-[15px] pl-2"
        >
          <span className="max-w-[120px] truncate text-[13px] text-nl-muted">{value}</span>
          <svg
            viewBox="0 0 24 24"
            className={`h-[18px] w-[18px] shrink-0 text-nl-muted transition-transform ${open ? 'rotate-90' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    );
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={`flex w-full items-center gap-3 px-4 py-[15px] text-left ${divider ? 'border-t border-nl-line' : ''}`}
    >
      <span className="text-nl-text">{icon}</span>
      <span className="flex-1 text-[15px] text-nl-text">{label}</span>
      <span className="max-w-[45%] truncate text-[13px] text-nl-muted">{value}</span>
      <svg
        viewBox="0 0 24 24"
        className={`h-[18px] w-[18px] shrink-0 text-nl-muted transition-transform ${open ? 'rotate-90' : ''}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="m9 6 6 6-6 6" />
      </svg>
    </button>
  );
}

const iconProps = {
  viewBox: '0 0 24 24',
  className: 'h-[22px] w-[22px]',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function RewardIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="8" width="18" height="13" rx="2" />
      <path d="M3 12h18M12 8v13M8 8c-2 0-3-1-3-2.5S6.5 3 8 4.5 12 8 12 8s2.5-2 4-3.5S19 4 19 5.5 18 8 16 8" />
    </svg>
  );
}

function SubmitIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg {...iconProps}>
      <rect x="2" y="6" width="20" height="13" rx="3" />
      <path d="M16 12.5h2M2 10h20" />
    </svg>
  );
}
