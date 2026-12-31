import { useCallback, useEffect, useState } from 'react';
import {
  BANNER_SIZE,
  createAdminBanner,
  deleteAdminBanner,
  getAdminBanners,
  setBannerSlot,
  bannerCost,
  type BannerSlotInfo,
  updateAdminBanner,
  type AdminBanner,
  type BannerForm,
  bannerPlacementLabel,
  isHouseAdBanner,
  HOUSE_AD_LINK,
} from '../../api/ads';
import { getAdminCategories } from '../../api/admin';
import { AdPaymentChips, AdPaymentFields } from '../../components/admin/AdPayment';
import { AdPerfLine, AdPerfPanel, AdvertiserPicker } from '../../components/admin/AdExtras';
import { AdminDatePicker } from '../../components/admin/AdminDatePicker';
import { adminApiErrorMessage } from '../../utils/adminApiError';
import { resolveMediaUrl } from '../../utils/mediaUrl';

function kstDateInput(iso: string | null, end: boolean): string {
  if (!iso) return '';
  const t = new Date(iso).getTime() - (end ? 1 : 0);
  const d = new Date(t + 9 * 3600_000);
  return d.toISOString().slice(0, 10);
}

const inputClass =
  'mt-1.5 h-11 w-full rounded-xl bg-background px-3.5 text-[15px] text-foreground ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50';

/** 배너 하나 추가·수정 칸 */
function BannerEditor({
  banner,
  mode,
  defaultPlacement,
  categoryNames,
  slotInfo,
  onDone,
  onCancel,
}: {
  banner?: AdminBanner;
  mode: BannerMode;
  defaultPlacement: string;
  categoryNames: string[];
  slotInfo?: BannerSlotInfo;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(banner?.title ?? '');
  const [link, setLink] = useState(banner?.link ?? '');
  const [linkMode, setLinkMode] = useState<'link' | 'inquiry' | 'none'>(
    isHouseAdBanner(banner?.link) ? 'inquiry' : banner?.link ? 'link' : 'none',
  );
  const [startsOn, setStartsOn] = useState(kstDateInput(banner?.startsAt ?? null, false));
  const [endsOn, setEndsOn] = useState(kstDateInput(banner?.endsAt ?? null, true));
  const [sortOrder, setSortOrder] = useState(String(banner?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(banner?.isActive ?? true);
  const [seconds, setSeconds] = useState(String(banner?.displaySeconds ?? 5));
  const [placement, setPlacement] = useState(banner?.placement ?? defaultPlacement);
  const [keywords, setKeywords] = useState(banner?.keywords ?? '');
  // 카테고리 자리는 얇은 배너(카테고리 선택 상자와 같은 높이)
  // 카테고리 배너도 홈 배너와 같은 크기(3:1)로 나온다 (12/13)
  const slim = false;
  const size = slim ? { w: 1200, h: 228, ratio: 1200 / 228, label: '1200×228px (얇은 배너)' } : { w: BANNER_SIZE.width, h: BANNER_SIZE.height, ratio: 3, label: `${BANNER_SIZE.width}×${BANNER_SIZE.height}px (3:1)` };
  const [paidUsdt, setPaidUsdt] = useState(banner?.paidUsdt != null ? String(banner.paidUsdt) : '');
  const [paidOn, setPaidOn] = useState(banner?.paidOn ?? '');
  const [advertiser, setAdvertiser] = useState(
    banner?.advertiserTelegramId != null ? String(banner.advertiserTelegramId) : '',
  );
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(
    banner ? resolveMediaUrl(banner.imageUrl) : null,
  );
  const [previewIsVideo, setPreviewIsVideo] = useState(Boolean(banner?.isVideo));
  /** 올린 영상의 길이(초) — 광고주와 이야기할 때 쓰게 보여 준다 (12/30) */
  const [videoSeconds, setVideoSeconds] = useState<number | null>(null);
  const [sizeNote, setSizeNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  // 움직이는 GIF·WebP 는 손대면 움직임이 사라진다 → 그대로 올리고 서버가 줄인다 (12/24)
  const isAnimated = (file: File) => /gif$/i.test(file.type) || /\.gif$/i.test(file.name);
  const isVideoFile = (file: File) => /^video\//i.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name);

  // 크거나 무거운 그림은 브라우저에서 권장 크기(가로 1200)로 줄이고 1MB 아래로 맞춘다
  const shrink = async (file: File, img: HTMLImageElement): Promise<File> => {
    if (isAnimated(file)) return file;
    const tooBig = file.size > BANNER_SIZE.maxMb * 1024 * 1024;
    const tooWide = img.width > size.w * 1.05;
    if (!tooBig && !tooWide) return file;
    const w = Math.min(img.width, size.w);
    const h = Math.round((img.height * w) / img.width);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of [0.92, 0.85, 0.75, 0.6]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', q));
      const out = blob && blob.type === 'image/webp' ? blob : await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', q));
      if (out && out.size <= BANNER_SIZE.maxMb * 1024 * 1024) {
        const ext = out.type === 'image/webp' ? 'webp' : 'jpg';
        return new File([out], file.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: out.type });
      }
    }
    return file;
  };

  const pick = (file: File | null) => {
    setImage(null);
    setSizeNote('');
    setMessage('');
    if (!file) return;
    setVideoSeconds(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    setPreviewIsVideo(isVideoFile(file));
    if (isVideoFile(file)) {
      if (file.size > BANNER_SIZE.videoMaxMb * 1024 * 1024) {
        setSizeNote(`영상이 너무 커요 (${(file.size / 1024 / 1024).toFixed(1)}MB). ${BANNER_SIZE.videoMaxMb}MB 이하로 올려 주세요.`);
        return;
      }
      setImage(file);
      setSizeNote(
        `영상 ${(file.size / 1024 / 1024).toFixed(1)}MB — [저장]을 누르면 서버가 ${size.w}×${size.h} 로 맞추고 소리를 빼서 2MB 안으로 줄여요 (앞 15초)`,
      );
      return;
    }
    const img = new Image();
    img.onload = () => {
      void (async () => {
        const ratio = img.width / img.height;
        const fitted = await shrink(file, img);
        // 12/28: 무거운 GIF 도 서버가 알아서 줄이거나 mp4 로 바꾼다 → 80MB 까지 받는다
        const limitMb = BANNER_SIZE.videoMaxMb;
        if (fitted.size > limitMb * 1024 * 1024) {
          setSizeNote(`파일이 너무 커요 (${(fitted.size / 1024 / 1024).toFixed(1)}MB). ${limitMb}MB 이하로 올려 주세요.`);
          return;
        }
        setImage(fitted);
        if (isAnimated(file)) {
          setSizeNote(
            `${img.width}×${img.height} 움직이는 그림 (${(file.size / 1024 / 1024).toFixed(1)}MB) — [저장]을 누르면 서버가 가로 ${size.w}로 줄여요. 그래도 무거우면 영상(mp4)으로 바꿔서 올라가요`,
          );
          return;
        }
        const shrunk = fitted !== file;
        const base = shrunk
          ? `${img.width}×${img.height} → 자동으로 줄였어요 (${Math.round(fitted.size / 1024)}KB)`
          : `${img.width}×${img.height}`;
        setSizeNote(
          Math.abs(ratio - size.ratio) > size.ratio * 0.06
            ? `${base} — 권장 ${size.w}×${size.h} 비율이 아니라 위아래가 잘릴 수 있어요`
            : `${base} ✓ [저장]을 누르면 바뀌어요`,
        );
      })();
    };
    img.onerror = () => {
      // 브라우저가 미리보기를 못 그려도 서버가 처리할 수 있으니 그대로 올린다
      if (file.size <= BANNER_SIZE.videoMaxMb * 1024 * 1024) {
        setImage(file);
        setSizeNote(`${(file.size / 1024 / 1024).toFixed(1)}MB — 미리보기는 못 그렸지만 [저장]을 누르면 서버가 맞춰서 올려요`);
        return;
      }
      setSizeNote('파일을 읽지 못했어요. JPG·PNG·WebP·GIF 그림이나 mp4 영상인지 확인해 주세요.');
    };
    img.src = url;
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const form: BannerForm = {
        title: title.trim(),
        link: link.trim(),
        startsOn,
        endsOn,
        sortOrder: Number(sortOrder) || 0,
        placement,
        isActive,
        paidUsdt,
        paidOn,
        advertiserTelegramId: advertiser,
        displaySeconds: Number(seconds) || 5,
        ...(mode === 'search' ? { keywords } : {}),
        image,
      };
      if (banner) await updateAdminBanner(banner.id, form);
      else await createAdminBanner(form);
      onDone();
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <h3 className="text-base font-bold text-foreground">{banner ? '배너 수정' : '새 배너'}</h3>
      <div>
        <p className="text-sm font-medium text-subtle">
          배너 · {size.label} · JPG·PNG·WebP·GIF·mp4 — 무거우면 서버가 알아서 줄여요 (무거운 GIF 는 mp4 로 바꿔요)
          
        </p>
        <label className="mt-2 block max-w-[600px] cursor-pointer overflow-hidden rounded-xl bg-muted ring-1 ring-border">
          {preview ? (
            previewIsVideo ? (
              <video
                src={preview}
                autoPlay
                muted
                loop
                playsInline
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  setVideoSeconds(Number.isFinite(d) && d > 0 ? Math.round(d * 10) / 10 : null);
                }}
                className={`block w-full object-cover ${slim ? 'aspect-[1200/228]' : 'aspect-[3/1]'}`}
              />
            ) : (
              <img src={preview} alt="" className={`block w-full object-cover ${slim ? 'aspect-[1200/228]' : 'aspect-[3/1]'}`} />
            )
          ) : (
            <div className={`flex w-full items-center justify-center text-sm text-muted-foreground ${slim ? 'aspect-[1200/228]' : 'aspect-[3/1]'}`}>
              눌러서 이미지·영상 선택
            </div>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4"
            className="hidden"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
        </label>
        {sizeNote && <p className="mt-1.5 text-xs text-subtle">{sizeNote}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {mode === 'category' && (
        <label className="block text-sm font-medium text-subtle sm:col-span-2">
          광고 자리
          <select value={placement} onChange={(e) => setPlacement(e.target.value)} className={inputClass}>
            <option value="category:all">전체 (카테고리 메인 · 전용 광고 없는 카테고리에도 나옴)</option>
            {categoryNames.map((name) => (
              <option key={name} value={`category:${name}`}>
                {name} (이 카테고리에 들어갔을 때만)
              </option>
            ))}
            {placement.startsWith('category:') &&
              placement !== 'category:all' &&
              !categoryNames.includes(placement.slice(9)) && <option value={placement}>{bannerPlacementLabel(placement)}</option>}
          </select>
        </label>
        )}
        {mode === 'search' && (
          <label className="block text-sm font-medium text-subtle sm:col-span-2">
            이 단어로 검색할 때만 보이기 <span className="text-muted-foreground">(쉼표로 여러 개 · 비우면 모든 검색에 나옴)</span>
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              className={inputClass}
              placeholder="예: 마사지, 스파, 마닐라"
            />
            <span className="mt-1 block text-xs text-muted-foreground">
              검색어에 단어가 들어 있는 광고가 있으면 그 광고만, 없으면 단어를 비워 둔 광고가 나와요.
            </span>
          </label>
        )}
        <label className="block text-sm font-medium text-subtle">
          광고 이름 (관리용)
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="예: AXPAY 11월" />
        </label>
        <div className="block text-sm font-medium text-subtle">
          누르면 어디로 갈지
          {/* 12/18: 우리 광고는 [제휴문의 연결]을 고르면 앱 안 제휴 문의 창이 열린다 (속으로는 t.me/Kplay33) */}
          <div className="mt-1.5 flex gap-1.5">
            {(
              [
                ['link', '텔레그램 링크'],
                ['inquiry', '📨 제휴문의 연결'],
                ['none', '이동 안 함'],
              ] as const
            ).map(([id, label]) => {
              const cur = isHouseAdBanner(link) ? 'inquiry' : link.trim() ? 'link' : linkMode === 'link' ? 'link' : 'none';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setLinkMode(id);
                    if (id === 'inquiry') setLink(HOUSE_AD_LINK);
                    else if (id === 'none') setLink('');
                    else if (isHouseAdBanner(link)) setLink('');
                  }}
                  className={`h-9 flex-1 rounded-lg text-xs font-bold ${cur === id ? 'bg-primary text-white' : 'bg-muted text-foreground'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {isHouseAdBanner(link) ? (
            <p className="mt-2 text-xs text-muted-foreground">누르면 앱 안의 제휴 문의 창이 열려요.</p>
          ) : (link.trim() || linkMode === 'link') ? (
            <input value={link} onChange={(e) => setLink(e.target.value)} className={inputClass} placeholder="https://t.me/아이디 또는 초대 링크" />
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">보여 주기만 하고 눌러도 이동하지 않아요.</p>
          )}
        </div>
        <div className="block text-sm font-medium text-subtle">
          시작일 (비우면 바로)
          <AdminDatePicker className="mt-1.5" value={startsOn} onChange={setStartsOn} placeholder="바로 시작" />
        </div>
        <div className="block text-sm font-medium text-subtle">
          종료일 (이 날까지 노출, 비우면 계속)
          <AdminDatePicker
            className="mt-1.5"
            value={endsOn}
            onChange={setEndsOn}
            placeholder="계속 노출"
            min={startsOn || undefined}
            quickBase={startsOn || undefined}
          />
        </div>
        <AdvertiserPicker value={advertiser} onChange={setAdvertiser} />
        <div />
        <AdPaymentFields usdt={paidUsdt} onUsdt={setPaidUsdt} paidOn={paidOn} onPaidOn={setPaidOn} />
        <label className="block text-sm font-medium text-subtle">
          ⏱ 노출 초 (한 바퀴에서 이 광고를 보여 줄 시간)
          <input type="number" min={1} max={600} value={seconds} onChange={(e) => setSeconds(e.target.value)} className={inputClass} />
          {videoSeconds !== null && (() => {
            const want = Math.ceil(videoSeconds);
            const now = Number(seconds) || 0;
            const short = now < want;
            return (
              <span className={`mt-1 flex flex-wrap items-center gap-2 text-xs ${short ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>
                🎬 올린 영상 길이 {videoSeconds}초
                {short
                  ? ` · 노출 ${now}초라 끝 ${Math.round((videoSeconds - now) * 10) / 10}초가 잘려요`
                  : ' · 영상이 끝까지 보여요'}
                {now !== want && (
                  <button
                    type="button"
                    onClick={() => setSeconds(String(want))}
                    className="rounded-lg bg-muted px-2 py-1 font-medium text-foreground ring-1 ring-border"
                  >
                    영상 길이에 맞추기 ({want}초)
                  </button>
                )}
              </span>
            );
          })()}
          {slotInfo && (() => {
            const mine = banner?.holdsSeconds ? banner.displaySeconds : 0;
            const left = slotInfo.totalSeconds - (slotInfo.usedSeconds - mine);
            const sec = Number(seconds) || 0;
            const cost = bannerCost(
              sec,
              slotInfo.pricePerSecond,
              startsOn ? `${startsOn}T00:00:00+09:00` : null,
              endsOn ? `${endsOn}T23:59:59+09:00` : null,
            );
            return (
              <span className={`mt-1 block text-xs ${sec > left ? 'text-destructive font-semibold' : 'text-muted-foreground'}`}>
                넣을 수 있는 시간 {Math.max(0, left)}초{sec > left ? ' · 초과! 저장이 안 돼요' : ''}
                {slotInfo.pricePerSecond > 0 &&
                  ` · 광고비 ${sec}초 × $${slotInfo.pricePerSecond} × ${cost.months}개월 = $${cost.amount}`}
              </span>
            );
          })()}
        </label>
        <label className="block text-sm font-medium text-subtle">
          순서 (작을수록 먼저)
          <input type="number" min={0} max={999} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={inputClass} />
        </label>
        <label className="flex items-center gap-2.5 self-end pb-3 text-sm text-foreground">
          <input type="checkbox" className="h-5 w-5" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          노출 켜기
        </label>
      </div>
      {message && <p className="text-sm text-destructive">{message}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={saving || (!banner && !image)} onClick={() => void save()} className="h-11 rounded-xl bg-primary px-6 text-[15px] font-semibold text-white disabled:opacity-50">
          {saving ? '저장 중…' : banner ? '수정 저장' : '배너 추가'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-11 rounded-xl bg-muted px-5 text-[15px] font-semibold text-foreground">
            취소
          </button>
        )}
      </div>
    </div>
  );
}

export type BannerMode = 'home' | 'category' | 'favorites' | 'search' | 'stars';

const isCategoryPlacement = (p: string | undefined) => (p ?? 'home').startsWith('category:');

/** 어드민 > 광고 관리: 홈 배너 광고(mode=home) / 카테고리 배너 광고(mode=category) / 즐겨찾기 배너(mode=favorites, 12/16) */
export function AdminBannerAdsPage({ mode = 'home' }: { mode?: BannerMode }) {


  const [categoryNames, setCategoryNames] = useState<string[]>([]);
  useEffect(() => {
    if (mode !== 'category') return;
    void getAdminCategories()
      .then((list) => setCategoryNames(list.filter((c) => c.isActive !== false).map((c) => c.name)))
      .catch(() => undefined);
  }, [mode]);
  const [banners, setBanners] = useState<AdminBanner[]>([]);
  const [slots, setSlots] = useState<Record<BannerMode, BannerSlotInfo> | null>(null);
  const [totalInput, setTotalInput] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [perfId, setPerfId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getAdminBanners();
      setBanners(data.banners);
      setSlots(data.slots);
      setTotalInput(String(data.slots[mode].totalSeconds));
      setPriceInput(String(data.slots[mode].pricePerSecond));
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '배너를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 목록 카드에 띄울 영상 길이 (12/30) */
  const [videoLens, setVideoLens] = useState<Record<string, number>>({});

  // 카드에서 바로 노출 초 바꾸기
  const [secEditId, setSecEditId] = useState<string | null>(null);
  const [secValue, setSecValue] = useState('');
  const saveSeconds = async (banner: AdminBanner) => {
    const sec = Number(secValue);
    if (!Number.isFinite(sec) || sec < 1 || sec > 600) {
      setMessage('노출 초는 1~600초로 넣어 주세요.');
      return;
    }
    try {
      await updateAdminBanner(banner.id, { displaySeconds: Math.round(sec) });
      setSecEditId(null);
      setMessage(`"${banner.title}" 노출 시간을 ${Math.round(sec)}초로 바꿨어요.`);
      await load();
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '바꾸지 못했습니다.'));
    }
  };

  const saveSlot = async () => {
    try {
      await setBannerSlot(mode, {
        totalSeconds: Number(totalInput),
        pricePerSecond: Number(priceInput) || 0,
      });
      setMessage('광고 시간·단가를 저장했어요.');
      await load();
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '저장하지 못했습니다.'));
    }
  };
  const slot = slots?.[mode];
  // 한 바퀴에 들어가는 광고(지금 시간을 차지하는 것) 순서대로
  const ring = banners
    .filter((b) => b.slot === mode && b.holdsSeconds)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const remove = async (banner: AdminBanner) => {
    if (!window.confirm(`"${banner.title}" 배너를 삭제할까요?`)) return;
    await deleteAdminBanner(banner.id);
    await load();
  };

  const modeOf = (p: string | undefined): BannerMode =>
    isCategoryPlacement(p)
      ? 'category'
      : p === 'favorites'
        ? 'favorites'
        : p === 'search'
          ? 'search'
          : p === 'stars'
            ? 'stars'
            : 'home';
  const modeBanners = banners.filter((b) => modeOf(b.placement) === mode);
  const shown = modeBanners;
  const liveCount = shown.filter((b) => b.live).length;
  // 카테고리 배너는 한 바퀴를 같이 쓰므로 새 배너는 '카테고리 메인' 자리로
  const defaultPlacement =
    mode === 'category'
      ? 'category:all'
      : mode === 'favorites'
        ? 'favorites'
        : mode === 'search'
          ? 'search'
          : mode === 'stars'
            ? 'stars'
            : 'home';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {mode === 'category'
            ? '카테고리 화면 위 · '
            : mode === 'favorites'
              ? '즐겨찾기 화면 맨 위 · '
              : mode === 'search'
                ? '홈 검색 결과 맨 위 · '
                : mode === 'stars'
                  ? '달맞이 화면 맨 위 · '
                  : '회원 홈 맨 위 · '}노출 중 {liveCount}개 · 전체 {shown.length}개
        </p>
        <button type="button" onClick={() => setAdding((v) => !v)} className="h-11 rounded-xl bg-primary px-5 text-[15px] font-semibold text-white">
          {adding ? '닫기' : '+ 배너 추가'}
        </button>
      </div>
      {message && <p className="text-sm text-foreground">{message}</p>}

      <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
        <p className="text-base font-bold text-foreground">
          ⏱ {mode === 'category' ? '카테고리 배너' : mode === 'favorites' ? '즐겨찾기 배너' : mode === 'search' ? '검색 결과 배너' : mode === 'stars' ? '달맞이 배너' : '홈 배너'} 광고 시간 (초 단위 판매)
        </p>
        <p className="mt-1 text-sm text-subtle">
          광고마다 산 초만큼 보여 주고 다음으로 넘어가요. 팔린 초를 합친 만큼이 한 바퀴이고, 남은 초는 그냥 건너뛰어요.
          {mode === 'category' && ' 카테고리 배너는 어느 카테고리 화면에서든 같은 한 바퀴가 돌아요.'}
        </p>
        {slot && (
          <>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="text-sm font-medium text-subtle">
                총 노출시간 (초)
                <input type="number" min={1} max={3600} value={totalInput} onChange={(e) => setTotalInput(e.target.value)} className={`${inputClass} w-32`} />
              </label>
              <label className="text-sm font-medium text-subtle">
                1초당 한 달 단가 (USDT)
                <input type="number" min={0} step="0.01" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} className={`${inputClass} w-40`} />
              </label>
              <button type="button" onClick={() => void saveSlot()} className="h-11 rounded-xl bg-primary px-5 text-[15px] font-semibold text-white">
                저장
              </button>
            </div>
            <p className="mt-4 text-sm font-semibold text-foreground">
              사용 {slot.usedSeconds}초 / 총 {slot.totalSeconds}초 · 남은 {Math.max(0, slot.totalSeconds - slot.usedSeconds)}초
              {slot.pricePerSecond > 0 && (
                <span className="ml-2 font-normal text-subtle">
                  (꽉 차면 한 달 ${Math.round(slot.totalSeconds * slot.pricePerSecond * 100) / 100})
                </span>
              )}
            </p>
            <div className="mt-2 flex h-7 w-full overflow-hidden rounded-lg bg-muted ring-1 ring-border">
              {ring.map((b, i) => (
                <div
                  key={b.id}
                  title={`${b.title} · ${b.displaySeconds}초`}
                  style={{ width: `${(b.displaySeconds / Math.max(1, slot.totalSeconds)) * 100}%` }}
                  className={`flex items-center justify-center overflow-hidden whitespace-nowrap border-r border-white/60 text-[11px] font-bold text-white ${
                    ['bg-indigo-500', 'bg-sky-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-violet-500'][i % 6]
                  }`}
                >
                  {b.displaySeconds}초
                </div>
              ))}
            </div>
            {ring.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                도는 순서: {ring.map((b) => `${b.title} ${b.displaySeconds}초`).join(' → ')}
              </p>
            )}
          </>
        )}
      </div>

      {adding && (
        <BannerEditor
          mode={mode}
          defaultPlacement={defaultPlacement}
          categoryNames={categoryNames}
          slotInfo={slot}
          onDone={() => {
            setAdding(false);
            void load();
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground shadow-[var(--hz-shadow)]">
          아직 배너가 없어요. [+ 배너 추가]로 넣어 주세요.
        </p>
      ) : (
        <div className="space-y-4">
          {shown.map((banner) =>
            editingId === banner.id ? (
              <BannerEditor
                key={banner.id}
                banner={banner}
                mode={mode}
                defaultPlacement={defaultPlacement}
                categoryNames={categoryNames}
                slotInfo={slot}
                onDone={() => {
                  setEditingId(null);
                  void load();
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div key={banner.id} className="flex flex-col flex-wrap overflow-hidden rounded-2xl bg-card shadow-[var(--hz-shadow)] sm:flex-row sm:items-center">
                {banner.isVideo ? (
                  <video
                    src={resolveMediaUrl(banner.imageUrl)}
                    autoPlay
                    muted
                    loop
                    playsInline
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0)
                        setVideoLens((m) =>
                          m[banner.id] ? m : { ...m, [banner.id]: Math.round(d * 10) / 10 },
                        );
                    }}
                    className="block w-full shrink-0 object-cover sm:w-[360px] aspect-[3/1]"
                  />
                ) : (
                                <img
                    src={resolveMediaUrl(banner.imageUrl)}
                    alt={banner.title}
                    className={`block w-full shrink-0 object-cover sm:w-[360px] aspect-[3/1]`}
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-base font-bold text-foreground">
                      {banner.title}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          banner.live ? 'bg-green-100 text-green-800' : 'bg-muted text-subtle'
                        }`}
                      >
                        {banner.live ? '노출 중' : banner.isActive ? '기간 밖' : '숨김'}
                      </span>
                    </p>
                    <p className="mt-1 truncate text-sm text-primary">
                      {isHouseAdBanner(banner.link) ? '📨 제휴문의 연결' : banner.link || '(링크 없음)'}
                      {banner.advertiserName && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          📢 {banner.advertiserName}
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 flex flex-wrap gap-1.5">
                      <AdPerfLine impressions={banner.impressions} clicks={banner.clicks} />
                      <AdPaymentChips
                        paidUsdt={banner.paidUsdt}
                        paidOn={banner.paidOn}
                        daysLeft={banner.daysLeft}
                        live={banner.isActive}
                      />
                    </p>
                    <p className="mt-1 text-sm text-subtle">
                      <span className="mr-1.5 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">
                        📍 {bannerPlacementLabel(banner.placement)}
                        {banner.keywords ? ` · 🔑 ${banner.keywords}` : ''}
                      </span>
                      {secEditId === banner.id ? (
                        <span className="mr-1.5 inline-flex items-center gap-1 align-middle">
                          <input
                            type="number"
                            min={1}
                            max={600}
                            autoFocus
                            value={secValue}
                            onChange={(e) => setSecValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void saveSeconds(banner);
                              if (e.key === 'Escape') setSecEditId(null);
                            }}
                            className="h-7 w-16 rounded-lg bg-background px-2 text-xs ring-1 ring-indigo-300"
                          />
                          <span className="text-xs">초</span>
                          <button type="button" onClick={() => void saveSeconds(banner)} className="h-7 rounded-lg bg-indigo-600 px-2.5 text-xs font-bold text-white">
                            저장
                          </button>
                          <button type="button" onClick={() => setSecEditId(null)} className="h-7 rounded-lg bg-muted px-2 text-xs">
                            취소
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          title="눌러서 노출 초 바꾸기"
                          onClick={() => {
                            setSecEditId(banner.id);
                            setSecValue(String(banner.displaySeconds));
                          }}
                          className="mr-1.5 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-200"
                        >
                          ⏱ {banner.displaySeconds}초 ✎
                          {slot && slot.pricePerSecond > 0 &&
                            ` · $${bannerCost(banner.displaySeconds, slot.pricePerSecond, banner.startsAt, banner.endsAt).amount}`}
                        </button>
                      )}
                      {banner.isVideo && videoLens[banner.id] !== undefined && (
                        <span
                          className={`mr-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${
                            banner.displaySeconds < videoLens[banner.id]
                              ? 'bg-rose-100 text-rose-800 ring-rose-200'
                              : 'bg-emerald-100 text-emerald-800 ring-emerald-200'
                          }`}
                          title="올라간 영상의 길이"
                        >
                          🎬 영상 {videoLens[banner.id]}초
                          {banner.displaySeconds < videoLens[banner.id]
                            ? ` · 끝 ${Math.round((videoLens[banner.id] - banner.displaySeconds) * 10) / 10}초 잘림`
                            : ''}
                        </span>
                      )}
                      순서 {banner.sortOrder} ·{' '}
                      {kstDateInput(banner.startsAt, false) || '처음부터'} ~ {kstDateInput(banner.endsAt, true) || '계속'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void updateAdminBanner(banner.id, { isActive: !banner.isActive })
                        .then(() => load())
                        .catch((error) => setMessage(adminApiErrorMessage(error, '바꾸지 못했습니다.')))
                    }
                    className={`h-10 rounded-xl px-4 text-sm font-semibold ${
                      banner.isActive ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'
                    }`}
                  >
                    {banner.isActive ? '숨김' : '다시 보이기'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerfId((v) => (v === banner.id ? null : banner.id))}
                    className="h-10 rounded-xl bg-sky-100 px-4 text-sm font-semibold text-sky-800"
                  >
                    📈 성과
                  </button>
                  <button type="button" onClick={() => setEditingId(banner.id)} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold text-foreground">
                    수정
                  </button>
                  <button type="button" onClick={() => void remove(banner)} className="h-10 rounded-xl px-4 text-sm font-semibold text-destructive hover:bg-destructive/10">
                    삭제
                  </button>
                </div>
                {perfId === banner.id && (
                  <div className="w-full p-4 pt-0 sm:basis-full">
                    <AdPerfPanel kind="banner" id={banner.id} />
                  </div>
                )}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
