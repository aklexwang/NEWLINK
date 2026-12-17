import { copyText } from '../../utils/copyText';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  approveChannel,
  getAdminStatsOps,
  collectAdminChannel,
  collectAdminChannels,
  requestAdminChannelJoin,
  deleteAdminChannel,
  getAdminCategories,
  getAdminChannels,
  promoteChannel,
  rejectChannel,
  rejectInvalidChannels,
  setAdminChannelsCategory,
  setAdminChannelsVisibility,
  updateAdminChannel,
} from '../../api/admin';
import { AdminCategoryChipBar } from '../../components/admin/AdminCategoryChipBar';
import { startCategoryRecheck, getCategoryRecheckProgress } from '../../api/notifications';
import { AdClientDetail } from '../../components/admin/AdClientInfo';
import { AdminChannelOpens } from '../../components/admin/AdminChannelOpens';
import { ChannelAvatarEditor } from '../../components/admin/ChannelAvatarEditor';
import { ChannelQuickPreview } from '../../components/admin/ChannelQuickPreview';
import {
  AdminEmptyState,
  AdminMessage,
  ChannelAvatar,
} from '../../components/admin/AdminTable';
import type { Channel, PendingChannel } from '../../types/channel';
import type { CategoryItem } from '../../types/categoryItem';
import { refreshAdminBadges } from '../../utils/adminBadges';
import { linkTypeLabel } from '../../utils/linkType';
import { AdminDatePicker } from '../../components/admin/AdminDatePicker';
import { todayKstYmd } from '../../utils/ymd';
import { adminApiErrorMessage } from '../../utils/adminApiError';
import { isInviteLink } from '../../utils/channelDetailPath';
import {
  dateInputToPromotedUntil,
  defaultPromoteDateInput,
  formatPromotedUntil,
  isPromotionActive,
  toDateInputValue,
} from '../../utils/promotion';
import { CategoryIcon } from '../../components/CategoryIcon';

const statusLabel: Record<string, string> = {
  pending: '대기',
  active: '승인',
  rejected: '거절',
};
const statusClass: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  active: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
};
const HIDE_REASONS = [
  '승인되지 않음',
  '관리자가 숨김',
  '아직 수집되지 않음',
  '채널·그룹 아님',
  '사라진 채널',
  '합쳐진 채널',
  '초대 만료',
  '외국어',
  '분류대기',
  '성인 카테고리',
  '불법 의심(관리자 확인)',
];

type Draft = {
  title: string;
  titleLocked: boolean;
  language: 'ko' | 'foreign' | 'unknown' | 'auto';
  category: string;
  categoryLocked: boolean;
  isVisible: boolean;
  illegalCleared: boolean;
};

function param(params: URLSearchParams, key: string) {
  return params.get(key) ?? '';
}

/** 조회율(0~1)을 "2%" / "0.5%" 로 */
function formatViewRatePct(rate: number | null | undefined): string {
  if (rate == null) return '-';
  const pct = rate * 100;
  return `${pct < 1 ? pct.toFixed(1) : Math.round(pct)}%`;
}

export function AdminLinksManagePage() {
  const [params, setParams] = useSearchParams();
  const [channels, setChannels] = useState<PendingChannel[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [queryInput, setQueryInput] = useState(param(params, 'q'));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // 편집 창은 화면 오른쪽에서 열린다(목록 아래로 펼치지 않음)
  useEffect(() => {
    if (!expandedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpandedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedId]);
  const [promoteDates, setPromoteDates] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saveHint, setSaveHint] = useState<Record<string, string>>({});
  const [bulkCategory, setBulkCategory] = useState('');
  const [linkDrafts, setLinkDrafts] = useState<Record<string, string>>({});
  const [collectingId, setCollectingId] = useState<string | null>(null);
  const [collectCooldownUntil, setCollectCooldownUntil] = useState<Record<string, number>>({});
  const [collectNow, setCollectNow] = useState(Date.now());

  const type = param(params, 'type');
  const page = Number(param(params, 'page') || '1');
  const collectFailedOnly = param(params, 'collectStatus') === 'failed';

  const patchParams = useCallback(
    (patch: Record<string, string | undefined>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (!value) next.delete(key);
        else next.set(key, value);
      }
      if (!('page' in patch)) next.set('page', '1');
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    // silent: 목록을 지우지 않고 뒤에서 새로 받기 (화면이 위로 튀지 않게)
    if (!opts?.silent) setLoading(true);
    try {
      const [result, categoryItems] = await Promise.all([
        getAdminChannels({
          status: collectFailedOnly ? undefined : param(params, 'status') || undefined,
          q: param(params, 'q') || undefined,
          category: param(params, 'category') || undefined,
          linkType: type === 'channel' || type === 'group' ? type : undefined,
          collectStatus: param(params, 'collectStatus') || undefined,
          visibility: (param(params, 'visibility') as 'visible' | 'hidden') || undefined,
          language: param(params, 'language') || undefined,
          source: param(params, 'source') || undefined,
          memberPage: param(params, 'memberPage') || undefined,
          hideReason: param(params, 'hideReason') || undefined,
          createdFrom: param(params, 'createdFrom') || undefined,
          sort: param(params, 'sort') || undefined,
          page,
          pageSize: Number(param(params, 'pageSize') || 50),
        }),
        getAdminCategories(),
      ]);
      setChannels(result.items);
      setTotal(result.total);
      setPageSize(result.pageSize);
      setCategoryCounts(result.categoryCounts ?? {});
      setSelectedIds(new Set());
      setCategories(categoryItems.filter((c) => c.isActive));
      setPromoteDates((prev) => {
        const next = { ...prev };
        for (const item of result.items) {
          if (next[item.id] === undefined) {
            next[item.id] = toDateInputValue(item.promotedUntil) || defaultPromoteDateInput();
          }
        }
        return next;
      });
      setMessage('');
    } catch {
      setMessage('목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [params, collectFailedOnly, type, page]);

  useEffect(() => {
    setQueryInput(param(params, 'q'));
  }, [params]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveDraft = async (channel: PendingChannel) => {
    const draft = drafts[channel.id] ?? draftFromChannel(channel);
    const languageLocked = draft.language !== 'auto';
    const language = languageLocked ? draft.language : channel.language;
    const payload: Parameters<typeof updateAdminChannel>[1] = {};
    if (draft.title.trim() && draft.title.trim() !== channel.title) payload.title = draft.title.trim();
    if (draft.titleLocked !== Boolean(channel.titleLocked)) payload.titleLocked = draft.titleLocked;
    if (draft.category !== channel.category) payload.category = draft.category;
    if (draft.categoryLocked !== Boolean(channel.categoryLocked)) payload.categoryLocked = draft.categoryLocked;
    if (draft.isVisible !== (channel.isVisible !== false)) payload.isVisible = draft.isVisible;
    if (draft.illegalCleared !== Boolean(channel.illegalCleared)) payload.illegalCleared = draft.illegalCleared;
    if (languageLocked !== Boolean(channel.languageLocked)) payload.languageLocked = languageLocked;
    if (languageLocked && language && language !== channel.language) {
      payload.language = language as 'ko' | 'foreign' | 'unknown';
      payload.languageLocked = true;
    }
    if (Object.keys(payload).length === 0) {
      setSaveHint((prev) => ({ ...prev, [channel.id]: '바뀐 내용이 없습니다' }));
      return;
    }
    try {
      await updateAdminChannel(channel.id, payload);
      setSaveHint((prev) => ({ ...prev, [channel.id]: '저장했습니다' }));
      await load();
    } catch {
      setSaveHint((prev) => ({ ...prev, [channel.id]: '저장에 실패했습니다' }));
    }
  };

  useEffect(() => {
    const pending = Object.values(collectCooldownUntil).some((until) => until > Date.now());
    if (!pending) return;
    const timer = window.setInterval(() => setCollectNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [collectCooldownUntil]);

  const collectButtonLabel = (id: string) => {
    if (collectingId === id) return '수집 중…';
    const left = Math.ceil(((collectCooldownUntil[id] ?? 0) - collectNow) / 1000);
    if (left > 0) return `다시 수집 (${left}초)`;
    return '지금 수집';
  };

  const handleCollect = async (id: string) => {
    if (collectingId === id) return;
    const left = (collectCooldownUntil[id] ?? 0) - Date.now();
    if (left > 0) return;
    setCollectingId(id);
    setCollectCooldownUntil((prev) => ({ ...prev, [id]: Date.now() + 60_000 }));
    try {
      const updated = await collectAdminChannel(id);
      setChannels((prev) => prev.map((item) => (item.id === id ? { ...item, ...updated } : item)));
      const note = (updated as { collectNote?: string | null }).collectNote;
      setMessage(note ? `수집이 끝났습니다 · ${note}` : '수집이 끝났습니다.');
      // 목록 아래쪽에서 누르면 맨 위 안내가 안 보이므로 버튼 옆에도 보여 준다
      setSaveHint((prev) => ({ ...prev, [id]: note ? `수집 끝 · ${note}` : '수집 끝' }));
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '수집에 실패했습니다.'));
    } finally {
      setCollectingId(null);
    }
  };

  const handleJoinRequest = async (id: string) => {
    try {
      const res = await requestAdminChannelJoin(id);
      setMessage(`입장 요청: ${res.outcome}`);
      setSaveHint((prev) => ({ ...prev, [id]: res.outcome }));
      if (res.ok) {
        setChannels((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, joinRequestedAt: new Date().toISOString() }
              : item,
          ),
        );
      }
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '입장 요청에 실패했습니다.'));
    }
  };

  const selectedList = [...selectedIds];
  const bulkDisabled = selectedList.length === 0;

  const handleBulkCollect = async () => {
    const ids = selectedList.slice(0, 20);
    if (ids.length === 0) return;
    try {
      const result = await collectAdminChannels(ids);
      const ok = result.results.filter((row) => row.ok).length;
      const fail = result.results.length - ok;
      await load();
      setMessage(`수집 완료 ${ok}건, 실패 ${fail}건`);
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '일괄 수집에 실패했습니다.'));
    }
  };

  const handleSaveLink = async (channel: PendingChannel) => {
    const link = (linkDrafts[channel.id] ?? channel.link).trim();
    if (!link) {
      setSaveHint((prev) => ({ ...prev, [channel.id]: '링크가 필요합니다' }));
      return;
    }
    if (link === channel.link) {
      setSaveHint((prev) => ({ ...prev, [channel.id]: '바뀐 링크가 없습니다' }));
      return;
    }
    try {
      await updateAdminChannel(channel.id, { link });
      setSaveHint((prev) => ({ ...prev, [channel.id]: '링크를 저장했습니다' }));
      await load();
    } catch (error) {
      setSaveHint((prev) => ({
        ...prev,
        [channel.id]: adminApiErrorMessage(error, '링크 저장에 실패했습니다'),
      }));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedList.length === 0) return;
    if (!window.confirm(`선택한 ${selectedList.length}개를 삭제할까요?`)) return;
    for (const id of selectedList) {
      await deleteAdminChannel(id);
    }
    setMessage('삭제가 끝났습니다.');
    await load();
  };

  const handleBulkCategory = async () => {
    if (!bulkCategory || selectedList.length === 0) return;
    const result = await setAdminChannelsCategory(selectedList, bulkCategory);
    await load();
    setMessage(`${result.updated}건의 카테고리를 바꿨습니다.`);
  };

  const handleBulkVisibility = async (isVisible: boolean) => {
    if (selectedList.length === 0) return;
    try {
      const result = await setAdminChannelsVisibility(selectedList, isVisible);
      if (!isVisible) {
        await load();
        setMessage(`${selectedList.length}건을 회원 화면에서 숨겼습니다.`);
        return;
      }
      // 한 번도 수집되지 않아 숨겨진 방은 바로 수집해서 노출되게 한다
      const uncollected = (result.stillHidden ?? [])
        .filter((item) => item.reason.startsWith('아직 수집되지 않음'))
        .slice(0, 20);
      if (uncollected.length > 0) {
        setMessage(`아직 수집되지 않은 ${uncollected.length}건을 지금 수집하는 중… (방마다 몇 초 걸려요)`);
        try {
          await collectAdminChannels(uncollected.map((item) => item.id));
        } catch {
          // 수집 실패는 아래에서 다시 확인한 이유로 알려 준다
        }
      }
      const recheck = uncollected.length > 0 ? await setAdminChannelsVisibility(selectedList, true) : result;
      await load();
      const still = recheck.stillHidden ?? [];
      if (still.length === 0) {
        setMessage(`${selectedList.length}건 모두 회원 화면에 노출됩니다.`);
      } else {
        const detail = still
          .slice(0, 5)
          .map((item) => `${item.title} (${item.reason})`)
          .join(', ');
        setMessage(
          `${selectedList.length - still.length}건 노출됨 · ${still.length}건은 아직 숨김: ${detail}${still.length > 5 ? ' 외' : ''}`,
        );
      }
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '노출 변경에 실패했습니다.'));
    }
  };

  const handleApprove = async (id: string) => {
    await approveChannel(id);
    setMessage('승인되었습니다.');
    await load();
  };
  const handleReject = async (id: string) => {
    await rejectChannel(id);
    setMessage('거절되었습니다.');
    await load();
  };
  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`"${title}" 방을 삭제할까요?\n지우면 되살릴 수 없어요.`)) return;
    await deleteAdminChannel(id);
    setMessage(`"${title}" 방을 삭제했어요.`);
    await load();
  };
  const handleAddToAds = async (channel: Channel, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (channel.status !== 'active') {
      setMessage('승인된 항목만 광고로 등록할 수 있습니다.');
      return;
    }
    const date = promoteDates[channel.id] || defaultPromoteDateInput();
    try {
      await promoteChannel(channel.id, dateInputToPromotedUntil(date));
      setMessage(`"${channel.title}"을(를) 광고로 등록했습니다.`);
      await load();
      refreshAdminBadges();
    } catch {
      setMessage('광고 추가에 실패했습니다.');
    }
  };

  const collectLabel: Record<string, string> = {
    ok: '성공',
    failed: '실패',
    private: '비공개',
    gone: '사라짐',
    invalid: '채널·그룹 아님',
    invite_only: '초대 전용',
    invite_expired: '초대 만료',
    merged: '합침',
  };
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const drawerChannel = expandedId ? (channels.find((item) => item.id === expandedId) ?? null) : null;
  const categoryOptions = categories.map((c) => c.name);

  // 왼쪽 목록에서 고른 방 (오른쪽 편집)
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const focusedChannel = channels.find((c) => c.id === focusedId) ?? channels[0] ?? null;

  // 오른쪽 편집 칸을 고른 방 줄 높이에 맞춰 내린다 (목록 아래로는 넘치지 않게)
  const splitRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const [panelTop, setPanelTop] = useState(0);
  useLayoutEffect(() => {
    const row = focusedChannel ? rowRefs.current.get(focusedChannel.id) : null;
    const list = listRef.current;
    const panel = panelRef.current;
    if (!row || !list || !panel) return;
    const listHeight = list.offsetHeight;
    const panelHeight = panel.offsetHeight;
    const wanted = row.offsetTop;
    const next = Math.max(0, Math.min(wanted, Math.max(0, listHeight - panelHeight)));
    setPanelTop((prev) => (prev === next ? prev : next));
  }, [focusedChannel, channels]);

  const moveFocus = useCallback(
    (delta: number) => {
      if (channels.length === 0) return;
      const index = Math.max(0, channels.findIndex((c) => c.id === focusedChannel?.id));
      const next = channels[Math.min(channels.length - 1, Math.max(0, index + delta))];
      if (next) setFocusedId(next.id);
    },
    [channels, focusedChannel],
  );

  // ↑↓ 키로 방 이동 (글 입력 중에는 동작 안 함)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || expandedId) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        moveFocus(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveFocus(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moveFocus, expandedId]);

  // 고른 카테고리(확인 전) + 확인 후 안내 문구
  const [pick, setPick] = useState<{ channelId: string; name: string } | null>(null);
  const [moveNotice, setMoveNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const pickedName = pick && pick.channelId === focusedChannel?.id ? pick.name : null;

  /** [확인]: 안내를 보여 준 뒤 저장하고 다음 방으로 */
  const confirmPick = async () => {
    if (!focusedChannel || !pickedName || confirming) return;
    if (selectedIds.size > 0 && selectedIds.has(focusedChannel.id)) {
      // 지금 보는 방이 체크돼 있으면 체크한 방 전체에 적용(저장·고정)
      setConfirming(true);
      // 다 끝나면 체크한 방들 다음(체크 안 된 첫 방)으로 넘어간다
      const lastIndex = Math.max(
        ...channels.map((c, i) => (selectedIds.has(c.id) ? i : -1)),
      );
      const afterId =
        channels.slice(lastIndex + 1).find((c) => !selectedIds.has(c.id))?.id ?? null;
      const targets = channels.filter((c) => selectedIds.has(c.id));
      const ids = [...selectedIds];
      setMoveNotice(`체크한 ${ids.length}개 방 → [${pickedName}] 카테고리로 넘어갑니다`);
      let ok = 0;
      try {
        for (const id of ids) {
          try {
            await updateAdminChannel(id, { category: pickedName, categoryLocked: true });
            ok += 1;
          } catch {
            // 하나 실패해도 나머지는 계속
          }
        }
        setChannels((prev) => prev.map((c) => (selectedIds.has(c.id) ? { ...c, category: pickedName } : c)));
        setMessage(
          `체크한 ${ids.length}개 중 ${ok}개를 [${pickedName}](으)로 옮겼어요. (고정됨)` +
            (targets.length ? ` · ${targets.slice(0, 3).map((c) => c.title).join(', ')}${targets.length > 3 ? ' 외' : ''}` : ''),
        );
        setSelectedIds(new Set());
        await new Promise((resolve) => setTimeout(resolve, 900));
        if (afterId) setFocusedId(afterId);
        void load({ silent: true });
      } finally {
        setPick(null);
        setMoveNotice(null);
        setConfirming(false);
      }
      return;
    }
    setConfirming(true);
    setMoveNotice(
      pickedName === focusedChannel.category
        ? `"${focusedChannel.title}" 은(는) 이미 [${pickedName}] 이에요 → 다음 방으로`
        : `"${focusedChannel.title}" → [${pickedName}] 카테고리로 넘어갑니다`,
    );
    const index = channels.findIndex((c) => c.id === focusedChannel.id);
    const nextId = channels[index + 1]?.id ?? null;
    try {
      if (pickedName !== focusedChannel.category) await moveCategory(focusedChannel, pickedName);
      // 안내를 잠깐 보여 준 뒤 다음 방으로
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (nextId) setFocusedId(nextId);
    } finally {
      setPick(null);
      setMoveNotice(null);
      setConfirming(false);
    }
  };

  const moveCategory = async (channel: { id: string; title: string; category: string }, next: string) => {
    try {
      await updateAdminChannel(channel.id, { category: next, categoryLocked: true });
      setMessage(`"${channel.title}" 카테고리를 ${channel.category} → ${next}(으)로 옮겼어요. (고정됨)`);
      // 바로 화면에 반영하고, 노출 여부 등은 뒤에서 다시 받는다
      setChannels((prev) => prev.map((c) => (c.id === channel.id ? { ...c, category: next } : c)));
      void load({ silent: true });
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '카테고리를 옮기지 못했습니다.'));
    }
  };

  return (
    <>
      <header className="px-4 pt-1 pb-4 md:px-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="mt-1 text-sm text-muted-foreground">목록은 서버에서 나눠 가져옵니다. 필터는 주소에 남습니다.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/register-link" className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90">
              링크 등록
            </Link>
          </div>
        </div>
        <div className="mt-4 inline-flex rounded-xl bg-muted p-1">
          {([['', '전체'], ['channel', '채널'], ['group', '그룹']] as const).map(([value, label]) => (
            <button
              key={value || 'all'}
              type="button"
              onClick={() => patchParams({ type: value })}
              className={`rounded-lg px-4 py-2 text-sm font-medium ${type === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {message && <AdminMessage message={message} />}
        <AdminCategoryChipBar
          categories={categories}
          selected={param(params, 'category')}
          onSelect={(value) => patchParams({ category: value })}
          counts={categoryCounts}
        />

        {param(params, 'category') === '분류대기' && <PendingAiPanel onDone={() => void load()} />}

        <div className="mb-4 flex flex-wrap gap-2">
          <select value={param(params, 'status')} onChange={(e) => patchParams({ status: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">상태 전체</option>
            <option value="active">승인</option>
            <option value="pending">대기</option>
            <option value="rejected">거절</option>
          </select>
          <select value={param(params, 'memberPage')} onChange={(e) => patchParams({ memberPage: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">회원 페이지 전체</option>
            <option value="yes">노출</option>
            <option value="no">숨김</option>
          </select>
          <select value={param(params, 'hideReason')} onChange={(e) => patchParams({ hideReason: e.target.value, memberPage: e.target.value ? 'no' : param(params, 'memberPage') })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">숨김 이유 전체</option>
            {HIDE_REASONS.map((reason) => (
              <option key={reason} value={reason}>{reason}</option>
            ))}
          </select>
          <select value={param(params, 'language')} onChange={(e) => patchParams({ language: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">언어 전체</option>
            <option value="ko">한국어</option>
            <option value="foreign">외국어</option>
            <option value="unknown">미확인</option>
          </select>
          <select value={param(params, 'collectStatus')} onChange={(e) => patchParams({ collectStatus: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">수집 상태 전체</option>
            <option value="invite_link">🔒 비공개 방(초대링크)</option>
            <option value="ok">성공</option>
            <option value="failed">실패 묶음</option>
            <option value="none">없음</option>
            <option value="invalid">채널·그룹 아님</option>
            <option value="gone">사라짐</option>
            <option value="private">비공개(상태)</option>
            <option value="invite_only">초대 전용(상태)</option>
            <option value="invite_expired">초대 만료</option>
          </select>
          <select value={param(params, 'source')} onChange={(e) => patchParams({ source: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">등록 경로 전체</option>
            <option value="auto">자동</option>
            <option value="admin">어드민</option>
            <option value="report">제보</option>
          </select>
          <select value={param(params, 'visibility')} onChange={(e) => patchParams({ visibility: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">공개 노출 전체</option>
            <option value="visible">활성</option>
            <option value="hidden">비활성</option>
          </select>
          <select value={param(params, 'sort')} onChange={(e) => patchParams({ sort: e.target.value })} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">최근 등록순</option>
            <option value="members_desc">구독자 많은순</option>
            <option value="collected_desc">최근 수집순</option>
            <option value="title_asc">이름순</option>
          </select>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {channels.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const allOnPage = channels.every((c) => selectedIds.has(c.id));
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  for (const c of channels) {
                    if (allOnPage) next.delete(c.id);
                    else next.add(c.id);
                  }
                  return next;
                });
              }}
              className="rounded-xl bg-card px-4 py-2 text-sm font-medium ring-1 ring-border hover:bg-muted"
            >
              {channels.every((c) => selectedIds.has(c.id))
                ? `이 페이지 선택 해제 (${channels.length})`
                : `이 페이지 전체 선택 (${channels.length})`}
            </button>
          )}
          {selectedList.length > 0 && (
            <span className="text-sm font-semibold text-primary">{selectedList.length}개 선택됨</span>
          )}
          <button type="button" disabled={bulkDisabled} onClick={() => void handleBulkVisibility(true)} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">노출 켜기</button>
          <button type="button" disabled={bulkDisabled} onClick={() => void handleBulkVisibility(false)} className="rounded-xl bg-slate-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">노출 끄기</button>
          <select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)} className="rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-border">
            <option value="">카테고리 일괄</option>
            {categoryOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <button type="button" disabled={bulkDisabled} onClick={() => void handleBulkCategory()} className="rounded-xl bg-card px-4 py-2 text-sm ring-1 ring-border disabled:opacity-50">카테고리 변경</button>
          <button type="button" disabled={bulkDisabled} onClick={() => void handleBulkCollect()} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50">지금 수집 (최대 20)</button>
          <button type="button" disabled={bulkDisabled} onClick={() => void handleBulkDelete()} className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600 disabled:opacity-50">삭제</button>
          {collectFailedOnly && (
            <button type="button" disabled={bulkDisabled} onClick={() => void rejectInvalidChannels(selectedList).then((r) => { setMessage(`${r.rejected}개를 숨김 처리했습니다.`); void load(); })} className="rounded-xl bg-slate-800 px-4 py-2 text-sm text-white disabled:opacity-50">
              선택한 invalid 숨김
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            patchParams({ q: queryInput.trim() });
          }}
          className="mb-4 flex gap-2"
        >
          <input
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="제목, username, 링크 검색"
            className="min-w-0 flex-1 rounded-xl bg-card px-4 py-2.5 text-sm outline-none focus:ring-ring/40 shadow-[var(--hz-shadow)]"
          />
          <button type="submit" className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white">검색</button>
        </form>

        {!loading && channels.length > 0 && (
          <label className="mb-2 flex w-1/2 cursor-pointer items-center gap-3 rounded-xl bg-card px-4 py-3 text-[15px] font-semibold shadow-[var(--hz-shadow)] hover:bg-muted">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={channels.every((c) => selectedIds.has(c.id))}
              ref={(el) => {
                if (el) {
                  const some = channels.some((c) => selectedIds.has(c.id));
                  el.indeterminate = some && !channels.every((c) => selectedIds.has(c.id));
                }
              }}
              onChange={(e) => {
                const on = e.target.checked;
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  for (const c of channels) {
                    if (on) next.add(c.id);
                    else next.delete(c.id);
                  }
                  return next;
                });
              }}
            />
            {param(params, 'q') ? `검색 결과 전체 선택 (${channels.length}개)` : `목록 전체 선택 (${channels.length}개)`}
            {selectedList.length > 0 && <span className="ml-auto text-sm text-primary">{selectedList.length}개 선택됨</span>}
          </label>
        )}

        {loading ? (
          <div className="h-32 animate-pulse rounded-[20px] bg-card shadow-[var(--hz-shadow)]" />
        ) : channels.length === 0 ? (
          <AdminEmptyState message="조건에 맞는 항목이 없습니다." />
        ) : (
          <div ref={splitRef} className="relative flex items-start gap-4">
            {/* 왼쪽: 방 목록 (누르면 오른쪽에서 카테고리 정하기, ↑↓ 키로 이동) */}
            <div ref={listRef} className="w-1/2 min-w-0 space-y-1.5">
              {channels.map((channel) => {
                const focused = focusedChannel?.id === channel.id;
                const pending = channel.category === '분류대기';
                return (
                  <div
                    key={channel.id}
                    ref={(el) => {
                      if (el) rowRefs.current.set(channel.id, el);
                      else rowRefs.current.delete(channel.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onClick={() => setFocusedId(channel.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setFocusedId(channel.id);
                    }}
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors ${
                      focused ? 'bg-primary/10 ring-2 ring-primary' : 'bg-card hover:bg-muted'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={selectedIds.has(channel.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(channel.id)) next.delete(channel.id);
                          else next.add(channel.id);
                          return next;
                        });
                      }}
                    />
                    <ChannelAvatar channel={channel} />
                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-foreground">
                        <span className="truncate">{channel.title}</span>
                        {channel.impersonation && (
                          <span className="shrink-0 rounded-md bg-red-500 px-1.5 py-[1px] text-[11px] font-bold text-white">
                            사칭주의
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {channel.username ? `@${channel.username}` : '비공개 초대방'} · {linkTypeLabel(channel.linkType)} ·{' '}
                        {channel.memberCount != null ? `${Number(channel.memberCount).toLocaleString()}명` : '회원 -'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[12px] font-bold ${
                        pending ? 'bg-amber-100 text-amber-800' : 'bg-muted text-foreground'
                      }`}
                    >
                      {channel.category}
                    </span>
                    {channel.memberPageVisible && channel.category === '성인' && (
                      <span className="shrink-0 rounded-lg bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-500">
                        🔞 성인 카테고리에서만
                      </span>
                    )}
                    {channel.inflationSuspected && (
                      <span
                        className="shrink-0 rounded-lg bg-red-500/15 px-2 py-1 text-[11px] font-semibold text-red-600"
                        title="최근 7일 글 조회수 중간값 ÷ 구독자. 정상 채널은 보통 10~40%"
                      >
                        구독자 부풀림 의심 · 조회율 {formatViewRatePct(channel.viewRate)}
                      </span>
                    )}
                    {!channel.memberPageVisible && (
                      <span className="shrink-0 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-600">
                        숨김 · {channel.memberPageReasonKey || channel.memberPageHiddenReason || '숨김'}
                      </span>
                    )}
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${channel.memberPageVisible ? 'bg-green-500' : 'bg-amber-500'}`}
                      title={channel.memberPageVisible ? '회원 화면 노출 중' : '회원 화면 숨김'}
                    />
                  </div>
                );
              })}
            </div>

            {/* 오른쪽: 고른 방 편집 (화면을 내려도 따라옴) */}
            <div
              ref={panelRef}
              className="w-1/2 min-w-0 transition-[margin] duration-200"
              style={{ marginTop: panelTop }}
            >
              {focusedChannel ? (
                <div className="rounded-2xl bg-card p-6 shadow-[var(--hz-shadow)]">
                  <div className="flex items-start gap-4">
                    <div className="scale-125 pt-1">
                      <ChannelAvatar channel={focusedChannel} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xl font-bold text-foreground">{focusedChannel.title}</p>
                      <p className="mt-1 text-sm text-subtle">
                        {focusedChannel.username ? `@${focusedChannel.username}` : '비공개 초대방'} ·{' '}
                        {linkTypeLabel(focusedChannel.linkType)} · 회원{' '}
                        {focusedChannel.memberCount != null ? Number(focusedChannel.memberCount).toLocaleString() : '-'}
                      </p>
                      <LinkCopyRow link={focusedChannel.link} />
                      <p className="mt-2 text-sm font-semibold">
                        {focusedChannel.memberPageVisible ? (
                          <span className="text-green-600">
                            ● 회원 화면 노출 중{focusedChannel.category === '성인' ? ' (성인 카테고리에서만)' : ''}
                          </span>
                        ) : (
                          <span className="text-amber-600">
                            ● 회원 화면 숨김 · {focusedChannel.memberPageReasonKey || focusedChannel.memberPageHiddenReason || '숨김'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(focusedChannel.id, focusedChannel.title)}
                          className="ml-3 rounded-lg bg-red-50 px-3 py-1 text-xs font-bold text-red-600 hover:bg-red-100"
                        >
                          🗑 이 방 삭제
                        </button>
                        {/* 12/16: 사칭 주의 표시 (회원 화면 방 이름 옆 빨간 딱지) */}
                        <button
                          type="button"
                          onClick={async () => {
                            const next = !focusedChannel.impersonation;
                            try {
                              await updateAdminChannel(focusedChannel.id, { impersonation: next });
                              setChannels((prev) =>
                                prev.map((item) => (item.id === focusedChannel.id ? { ...item, impersonation: next } : item)),
                              );
                            } catch {
                              /* 실패하면 그대로 */
                            }
                          }}
                          className={`ml-2 rounded-lg px-3 py-1 text-xs font-bold ${
                            focusedChannel.impersonation
                              ? 'bg-[#ff4d4f] text-white hover:bg-[#e04345]'
                              : 'bg-red-50 text-red-600 hover:bg-red-100'
                          }`}
                          title="공식 채널이 사칭이라고 밝힌 방에 켜세요. 회원 화면 이름 옆에 '⚠ 사칭 주의'가 붙어요."
                        >
                          {focusedChannel.impersonation ? '⚠ 사칭 표시 중 (끄기)' : '⚠ 사칭 표시'}
                        </button>
                        {/* 12/17: 게시글 사진 저장 — 운영자와 협의된 방만. 방이 없어져도 피드에 사진 (영상은 안 함) */}
                        <button
                          type="button"
                          onClick={async () => {
                            const next = !focusedChannel.savePhotos;
                            try {
                              await updateAdminChannel(focusedChannel.id, { savePhotos: next });
                              setChannels((prev) =>
                                prev.map((item) => (item.id === focusedChannel.id ? { ...item, savePhotos: next } : item)),
                              );
                            } catch {
                              /* 실패하면 그대로 */
                            }
                          }}
                          className={`ml-2 rounded-lg px-3 py-1 text-xs font-bold ${
                            focusedChannel.savePhotos
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                          title="운영자와 협의된 방만 켜세요. 이 방 게시글 사진을 작게 줄여 우리 서버에 저장해서, 방이 없어져도 피드에 사진이 나와요. 영상은 저장하지 않아요."
                        >
                          {focusedChannel.savePhotos ? '📷 사진 저장 중 (끄기)' : '📷 사진 저장'}
                        </button>
                      </p>
                      {focusedChannel.inflationSuspected && (
                        <p className="mt-1 text-sm font-semibold text-red-600">
                          ● 구독자 부풀림 의심 · 조회율 {formatViewRatePct(focusedChannel.viewRate)}
                          <span className="ml-1 font-normal text-muted-foreground">
                            (최근 글 조회수가 구독자에 비해 너무 적어요. 정상 채널은 보통 10~40%)
                          </span>
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        // 새 창(작은 팝업 창)으로 열기
                        const w = 520;
                        const h = 820;
                        const left = Math.max(0, window.screenX + window.outerWidth - w - 40);
                        const top = Math.max(0, window.screenY + 60);
                        window.open(
                          focusedChannel.link,
                          `tg-${focusedChannel.id}`,
                          `popup=yes,width=${w},height=${h},left=${left},top=${top},noopener=yes`,
                        );
                      }}
                      className="flex shrink-0 items-center gap-2 rounded-xl bg-[#2AABEE] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-90"
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                        <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
                      </svg>
                      텔레그램에서 열기
                    </button>
                  </div>

                  {(focusedChannel.collectStatus === 'invite_only' ||
                    focusedChannel.link.includes('/+') ||
                    focusedChannel.link.includes('/joinchat/')) &&
                    ((focusedChannel as { joinRequestedAt?: string | null })
                      .joinRequestedAt ? (
                      <p className="mt-3 text-sm text-subtle">
                        🔒 입장 요청함 — 운영자 승인을 기다리는 중입니다. 승인되면 글·조회가
                        자동으로 채워집니다. (상태는 <span className="font-semibold">입장 요청</span> 메뉴에서)
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleJoinRequest(focusedChannel.id)}
                        className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-accent"
                      >
                        🔑 입장 요청 보내기 (승인 필요 방)
                      </button>
                    ))}

                  <ChannelQuickPreview channelId={focusedChannel.id} />

                  {!focusedChannel.illegalCleared &&
                    (focusedChannel.memberPageReasonKey || focusedChannel.memberPageHiddenReason) === '불법 의심(관리자 확인)' && (
                      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-500/10 px-4 py-3 ring-1 ring-amber-500/30">
                        <p className="min-w-0 flex-1 text-sm text-foreground">
                          <b className="text-amber-700">불법 의심으로 숨겨진 방이에요.</b> 카테고리를 골라도 이 숨김은 그대로예요.
                          들어가 보고 문제없으면 [숨김 풀기], 이상하면 [삭제]를 누르세요.
                        </p>
                        <button
                          type="button"
                          disabled={confirming}
                          onClick={async () => {
                            try {
                              await updateAdminChannel(focusedChannel.id, { illegalCleared: true });
                              setMessage(`"${focusedChannel.title}" 불법 의심을 문제없음으로 풀었어요.`);
                              setChannels((prev) => prev.map((c) => (c.id === focusedChannel.id ? { ...c, illegalCleared: true } : c)));
                              void load({ silent: true });
                            } catch (error) {
                              setMessage(adminApiErrorMessage(error, '풀지 못했습니다.'));
                            }
                          }}
                          className="h-10 shrink-0 rounded-xl bg-amber-500 px-4 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-40"
                        >
                          문제없음 → 숨김 풀기
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(focusedChannel.id, focusedChannel.title)}
                          className="h-10 shrink-0 rounded-xl bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700"
                        >
                          이상함 → 삭제
                        </button>
                      </div>
                    )}

                  <p className="mt-6 text-sm font-semibold text-subtle">
                    카테고리 고르기 <span className="font-normal">(고른 뒤 [확인]을 누르면 저장·고정되고 다음 방으로 넘어가요)</span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {categories
                      .filter((c) => c.isActive && c.name !== '분류대기')
                      .map((c) => {
                        const current = focusedChannel.category === c.name;
                        const chosen = pickedName === c.name;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={confirming}
                            onClick={() => setPick({ channelId: focusedChannel.id, name: c.name })}
                            className={`h-11 rounded-xl px-4 text-[14px] font-bold transition-colors ${
                              chosen
                                ? 'bg-primary text-white ring-2 ring-primary/40'
                                : current
                                  ? 'bg-green-500/15 text-green-600 ring-1 ring-green-500/50'
                                  : 'bg-muted text-foreground hover:bg-primary/15'
                            }`}
                          >
                            <CategoryIcon emoji={c.emoji} iconUrl={c.iconUrl} size="sm" className="mr-1.5 inline-flex align-[-4px] bg-transparent" />
                            {c.name}
                          </button>
                        );
                      })}
                  </div>

                  {moveNotice ? (
                    <div className="mt-4 rounded-xl bg-green-500 px-4 py-3 text-[15px] font-bold text-white">✅ {moveNotice}</div>
                  ) : (
                    <div className="mt-4 flex items-center gap-3">
                      <p className="flex-1 text-sm text-subtle">
                        {pickedName ? (
                          <>
                            고른 카테고리: <b className="text-foreground">{pickedName}</b>
                            {selectedIds.size > 0 && selectedIds.has(focusedChannel.id) ? (
                              <b className="ml-1 text-primary">· 체크한 {selectedIds.size}개 방에 적용</b>
                            ) : pickedName === focusedChannel.category ? (
                              ' (지금과 같아요)'
                            ) : (
                              ''
                            )}
                          </>
                        ) : (
                          '카테고리를 고르세요.'
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={!pickedName || confirming}
                        onClick={() => void confirmPick()}
                        className="h-11 min-w-[120px] rounded-xl bg-primary px-6 text-[15px] font-bold text-white disabled:opacity-40"
                      >
                        확인
                      </button>
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap gap-2 border-t border-border pt-4">
                    <button type="button" onClick={() => moveFocus(-1)} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold text-foreground">
                      ↑ 이전 방
                    </button>
                    <button type="button" onClick={() => moveFocus(1)} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold text-foreground">
                      다음 방 ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrafts((prev) => (prev[focusedChannel.id] ? prev : { ...prev, [focusedChannel.id]: draftFromChannel(focusedChannel) }));
                        setExpandedId(focusedChannel.id);
                      }}
                      className="ml-auto h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white"
                    >
                      자세히 편집 (이름·노출·광고 등)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-[var(--hz-shadow)]">
                  왼쪽에서 방을 고르세요.
                </div>
              )}
            </div>
          </div>
        )}

        {drawerChannel && (() => {
          const channel = drawerChannel;
          const draft = drafts[channel.id] ?? draftFromChannel(channel);
          const setDraft = (patch: Partial<Draft>) =>
            setDrafts((prev) => ({ ...prev, [channel.id]: { ...draft, ...patch } }));
          const inputClass =
            'mt-1.5 h-11 w-full rounded-xl bg-card px-3.5 text-[15px] text-foreground ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50';
          const checkClass = 'flex items-center gap-2.5 text-sm text-foreground';
          const showIllegal =
            channel.memberPageReasonKey === '불법 의심(관리자 확인)' ||
            draft.illegalCleared ||
            Boolean(channel.illegalCleared);
          return (
            <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={`${channel.title} 편집`}>
              <button type="button" aria-label="닫기" className="absolute inset-0 bg-black/40" onClick={() => setExpandedId(null)} />
              <aside className="relative flex h-full w-full max-w-[600px] flex-col bg-background shadow-2xl">
                {/* 머리글 */}
                <div className="flex items-start gap-4 border-b border-border bg-card px-6 py-5">
                  <div className="scale-125 pt-1"><ChannelAvatar channel={channel} /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xl font-bold text-foreground">{channel.title}</p>
                    <p className="mt-1 text-sm text-subtle">
                      @{channel.username || '아이디 없음'} · {linkTypeLabel(channel.linkType)} · {channel.category}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                      <span className={`rounded-full px-2.5 py-1 font-medium ${statusClass[channel.status]}`}>{statusLabel[channel.status]}</span>
                      {channel.memberPageVisible ? (
                        <span className="rounded-full bg-green-100 px-2.5 py-1 font-medium text-green-800">회원 페이지 노출</span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800">
                          숨김 · {channel.memberPageReasonKey || channel.memberPageHiddenReason || '숨김'}
                        </span>
                      )}
                      {channel.collectStatus && (
                        <span className="rounded-full bg-muted px-2.5 py-1 text-subtle">
                          수집 {collectLabel[channel.collectStatus] ?? channel.collectStatus}
                        </span>
                      )}
                    </div>
                  </div>
                  <button type="button" onClick={() => setExpandedId(null)} className="rounded-full p-2 text-lg text-muted-foreground hover:bg-muted" aria-label="닫기">✕</button>
                </div>

                <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5" onClick={(e) => e.stopPropagation()}>
                  <a href={channel.link} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium text-primary hover:underline">
                    {channel.link}
                  </a>
                  {channel.collectError && (
                    <p className="-mt-3 text-sm text-muted-foreground">수집 메모 · {channel.collectError}</p>
                  )}

                  {/* 기본 정보 */}
                  <section className="space-y-4 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
                    <h3 className="text-base font-bold text-foreground">기본 정보</h3>
                    <label className="block text-sm font-medium text-subtle">
                      제목
                      <input
                        value={draft.title}
                        onChange={(e) => {
                          const title = e.target.value;
                          // 제목을 바꾸면 수집이 덮어쓰지 않도록 고정을 자동으로 켠다(풀고 싶으면 체크 해제)
                          const changed = title.trim() !== channel.title;
                          setDraft({ title, titleLocked: changed ? true : Boolean(channel.titleLocked) });
                        }}
                        className={inputClass}
                      />
                    </label>
                    <label className={checkClass}>
                      <input type="checkbox" className="h-5 w-5" checked={draft.titleLocked} onChange={(e) => setDraft({ titleLocked: e.target.checked })} />
                      제목 고정 <span className="text-xs text-muted-foreground">(풀면 다음 수집 때 텔레그램 제목으로 바뀝니다)</span>
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-sm font-medium text-subtle">
                        카테고리
                        <select value={draft.category} onChange={(e) => setDraft({ category: e.target.value })} className={inputClass}>
                          {!categoryOptions.includes(draft.category) && <option value={draft.category}>{draft.category}</option>}
                          {categoryOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                        </select>
                      </label>
                      <label className="block text-sm font-medium text-subtle">
                        언어
                        <select value={draft.language} onChange={(e) => setDraft({ language: e.target.value as Draft['language'] })} className={inputClass}>
                          <option value="auto">자동 판별</option>
                          <option value="ko">한국어</option>
                          <option value="foreign">외국어</option>
                          <option value="unknown">미확인</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-3">
                      <label className={checkClass}>
                        <input type="checkbox" className="h-5 w-5" checked={draft.categoryLocked} onChange={(e) => setDraft({ categoryLocked: e.target.checked })} />
                        분류 고정
                      </label>
                      <label className={checkClass}>
                        <input type="checkbox" className="h-5 w-5" checked={draft.isVisible} onChange={(e) => setDraft({ isVisible: e.target.checked })} />
                        회원 화면에 공개
                      </label>
                      {showIllegal && (
                        <label className={checkClass}>
                          <input type="checkbox" className="h-5 w-5" checked={draft.illegalCleared} onChange={(e) => setDraft({ illegalCleared: e.target.checked })} />
                          {draft.illegalCleared ? '불법 의심 문제없음 (해제하면 다시 숨김)' : '불법 의심 · 문제없음으로 풀기'}
                        </label>
                      )}
                    </div>
                  </section>

                  {/* 초대 링크 */}
                  {(channel.collectStatus === 'invite_expired' ||
                    channel.collectStatus === 'invite_only' ||
                    isInviteLink(channel.link)) && (
                    <section className="space-y-3 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
                      <h3 className="text-base font-bold text-foreground">초대 링크</h3>
                      <p className="text-sm text-subtle">초대 링크는 위 [저장]과 따로, 여기서 바꿔 저장해요.</p>
                      <input
                        value={linkDrafts[channel.id] ?? channel.link}
                        onChange={(e) => setLinkDrafts((prev) => ({ ...prev, [channel.id]: e.target.value }))}
                        className={inputClass}
                      />
                      <button type="button" onClick={() => void handleSaveLink(channel)} className="h-10 rounded-xl bg-warning px-4 text-sm font-semibold text-white">
                        링크 저장
                      </button>
                    </section>
                  )}

                  {/* 아이콘 */}
                  <section className="space-y-3 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
                    <h3 className="text-base font-bold text-foreground">아이콘</h3>
                    <ChannelAvatarEditor
                      key={`${channel.id}-${channel.avatarUrl ?? 'none'}`}
                      channelId={channel.id}
                      link={channel.link}
                      avatarUrl={channel.avatarUrl}
                      avatarApproved={channel.avatarApproved}
                      linkType={channel.linkType}
                      onUpdated={(patch) => setChannels((prev) => prev.map((item) => (item.id === channel.id ? { ...item, ...patch } : item)))}
                    />
                  </section>

                  {/* 광고: 지금 광고 중인 방만 */}
                  {channel.status === 'active' && isPromotionActive(channel.isPromoted, channel.promotedUntil) && (
                    <section className="space-y-3 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
                      <h3 className="text-base font-bold text-foreground">홈 광고</h3>
                      {isPromotionActive(channel.isPromoted, channel.promotedUntil) && channel.promotedUntil && (
                        <p className="text-sm text-primary">노출 종료: {formatPromotedUntil(channel.promotedUntil)}</p>
                      )}
                      {channel.isPromoted && <AdClientDetail channel={channel} />}
                      <div className="flex flex-wrap gap-2">
                        <AdminDatePicker className="min-w-[230px]" clearable={false} min={todayKstYmd()} value={promoteDates[channel.id] ?? defaultPromoteDateInput()} onChange={(value) => setPromoteDates((prev) => ({ ...prev, [channel.id]: value }))} />
                        <button type="button" onClick={(e) => handleAddToAds(channel, e)} className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-white">
                          {channel.isPromoted ? '광고 기간 변경' : '광고 추가하기'}
                        </button>
                      </div>
                    </section>
                  )}

                  {/* 활동 */}
                  <section className="space-y-3 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
                    <h3 className="text-base font-bold text-foreground">활동</h3>
                    <div className="text-sm"><AdminChannelOpens channelId={channel.id} /></div>
                    <p className="text-sm text-subtle">
                      제보 보상은{' '}
                      <Link to="/admin/pending?tab=payout" className="font-semibold text-primary underline">제보·보상 화면</Link>
                      에서 지급해요.
                      {channel.rewardTonAmount != null && channel.rewardTonAmount > 0 ? ` (TON ${channel.rewardTonAmount} 기록됨)` : ''}
                    </p>
                  </section>
                </div>

                {/* 아래 고정 버튼 */}
                <div className="border-t border-border bg-card px-6 py-4">
                  {saveHint[channel.id] && <p className="mb-2 text-sm text-subtle">{saveHint[channel.id]}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => void handleSaveDraft(channel)} className="h-11 rounded-xl bg-primary px-6 text-[15px] font-semibold text-white">저장</button>
                    <button type="button" disabled={collectingId === channel.id || (collectCooldownUntil[channel.id] ?? 0) > collectNow} onClick={() => void handleCollect(channel.id)} className="h-11 rounded-xl bg-muted px-5 text-[15px] font-semibold text-foreground disabled:opacity-50">
                      {collectButtonLabel(channel.id)}
                    </button>
                    {channel.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => handleApprove(channel.id)} className="h-11 rounded-xl bg-success px-5 text-[15px] font-semibold text-white">승인</button>
                        <button type="button" onClick={() => handleReject(channel.id)} className="h-11 rounded-xl bg-muted px-5 text-[15px] font-semibold text-foreground">거절</button>
                      </>
                    )}
                    {channel.status === 'rejected' && (
                      <button type="button" onClick={() => handleApprove(channel.id)} className="h-11 rounded-xl bg-success px-5 text-[15px] font-semibold text-white">재승인</button>
                    )}
                    <button type="button" onClick={() => handleDelete(channel.id, channel.title)} className="ml-auto h-11 rounded-xl px-4 text-[15px] font-semibold text-destructive hover:bg-destructive/10">삭제</button>
                  </div>
                </div>
              </aside>
            </div>
          );
        })()}

        <div className="mt-4 flex items-center justify-between text-sm text-subtle">
          <span>총 {total}건 · {page}/{totalPages}페이지</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => patchParams({ page: String(page - 1) })} className="rounded-lg bg-card px-3 py-1.5 ring-1 ring-border disabled:opacity-40">이전</button>
            <button type="button" disabled={page >= totalPages} onClick={() => patchParams({ page: String(page + 1) })} className="rounded-lg bg-card px-3 py-1.5 ring-1 ring-border disabled:opacity-40">다음</button>
          </div>
        </div>
      </div>
    </>
  );
}

function draftFromChannel(channel: PendingChannel): Draft {
  return {
    title: channel.title,
    titleLocked: Boolean(channel.titleLocked),
    language: channel.languageLocked ? (channel.language ?? 'unknown') : 'auto',
    category: channel.category,
    categoryLocked: Boolean(channel.categoryLocked),
    isVisible: channel.isVisible !== false,
    illegalCleared: Boolean(channel.illegalCleared),
  };
}

/** 분류대기 칩을 골랐을 때: AI 로 한꺼번에 분류하기 */
function PendingAiPanel({ onDone }: { onDone: () => void }) {
  const [ai, setAi] = useState<{ today: number; dailyMax: number; configured: boolean; stopped: boolean } | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState('');

  useEffect(() => {
    let alive = true;
    getAdminStatsOps()
      .then((ops) => {
        if (alive && ops.categoryAi) setAi(ops.categoryAi);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [running]);

  const left = ai ? (ai.stopped ? 0 : Math.max(0, ai.dailyMax - ai.today)) : null;
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const run = async () => {
    setRunning(true);
    setResult('');
    setProgress({ done: 0, total: 0 });
    try {
      await startCategoryRecheck('분류대기');
      // 서버가 하나씩 분류하는 동안 진행률을 읽어 온다
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const p = await getCategoryRecheckProgress();
        setProgress({ done: p.done, total: p.total });
        if (!p.running) {
          if (p.error) throw new Error(p.error);
          setResult(
            p.total === 0
              ? '분류할 방이 없어요.'
              : `${p.total}개 중 ${p.changed}개를 카테고리로 옮겼어요.${
                  p.changed < p.total ? ' 나머지는 AI도 확신하지 못해 분류대기로 남았어요.' : ''
                }`,
          );
          break;
        }
      }
      onDone();
    } catch (error) {
      // 원인을 알 수 있게 서버가 준 오류(또는 연결 오류)를 같이 보여 준다
      const e = error as { response?: { status?: number; data?: { message?: unknown } }; message?: string };
      const serverMsg = typeof e.response?.data?.message === 'string' ? e.response.data.message : null;
      const detail = e.response?.status
        ? `서버 응답 ${e.response.status}${serverMsg ? ` · ${serverMsg}` : ''}`
        : (e.message || '연결이 끊김');
      setResult(`AI 분류 중 오류가 났어요. 잠시 뒤 다시 눌러 주세요. (${detail})`);
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };
  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-violet-500/10 px-4 py-3 ring-1 ring-violet-500/30">
      <div className="mr-auto text-sm">
        <p className="font-semibold text-foreground">🤖 분류대기 방을 AI가 게시글·소개글을 보고 카테고리를 정해요</p>
        <p className="mt-0.5 text-muted-foreground">
          {ai == null
            ? 'AI 사용량 확인 중…'
            : !ai.configured
              ? 'AI 키가 설정되지 않았어요.'
              : `오늘 AI ${ai.today}/${ai.dailyMax} 사용 · 남은 ${left}회 (매일 0시 초기화)`}
          {result && <span className="ml-2 font-semibold text-foreground">{result}</span>}
        </p>
      </div>
      {running && progress && (
        <div className="flex min-w-[220px] items-center gap-2">
          <div className="h-2 w-40 overflow-hidden rounded-full bg-foreground/10">
            <div className="h-full rounded-full bg-violet-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm font-bold tabular-nums text-foreground">{pct}%</span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {progress.done}/{progress.total || '…'}
          </span>
        </div>
      )}
      <button
        type="button"
        disabled={running || !ai?.configured || left === 0}
        onClick={() => void run()}
        className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        {running ? 'AI 분류 중…' : left === 0 ? '오늘 AI 한도 다 씀' : 'AI로 분류하기'}
      </button>
    </div>
  );
}

/** 상세 패널: 텔레그램 주소 + 복사 버튼 (주소를 보고 직접 열어 판단할 수 있게) */
function LinkCopyRow({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  if (!link) return null;
  const copy = async () => {
    const ok = await copyText(link);
    if (!ok) {
      window.prompt('자동 복사가 막혀 있어요. 아래 주소를 직접 복사해 주세요 (Ctrl+C)', link);
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="mt-1.5 flex min-w-0 items-center gap-2">
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 truncate font-mono text-sm text-sky-600 hover:underline"
        title={link}
      >
        {link.replace(/^https?:\/\//, '')}
      </a>
      <button
        type="button"
        onClick={() => void copy()}
        className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold transition-colors ${
          copied
            ? 'border-green-500 bg-green-50 text-green-700'
            : 'border-border bg-card text-foreground hover:bg-muted'
        }`}
      >
        {copied ? '복사됨' : '복사'}
      </button>
    </div>
  );
}
