import { useCallback, useEffect, useState } from 'react';
import {
  getAdminEmergencyNotice,
  getNoticeChannelStatus,
  postToNoticeChannel,
  type NoticeChannelStatus,
  saveAdminEmergencyNotice,
  type AdminEmergencyNotice,
} from '../../api/notices';
import {
  createAdminNotice,
  deleteAdminNotice,
  getAdminNotices,
  updateAdminNotice,
  uploadNoticeMedia,
  type AdminNotice,
  type NoticeMedia,
} from '../../api/notices';
import { resolveMediaUrl } from '../../utils/mediaUrl';
import { adminApiErrorMessage } from '../../utils/adminApiError';

const inputClass =
  'mt-1.5 w-full rounded-xl bg-background px-3.5 py-2.5 text-[15px] ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50';

function NoticeEditor({
  notice,
  onDone,
  onCancel,
}: {
  notice?: AdminNotice;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(notice?.body ?? '');
  const [pinned, setPinned] = useState(notice?.pinned ?? false);
  const [published, setPublished] = useState(notice?.published ?? true);
  const [media, setMedia] = useState<NoticeMedia[]>(notice?.media ?? []);
  const [uploading, setUploading] = useState(0);

  // 사진·영상 올리기 (여러 개 한 번에, 최대 10개)
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files].slice(0, Math.max(0, 10 - media.length));
    if (list.length < files.length) setError('사진·영상은 공지 하나에 10개까지예요.');
    for (const file of list) {
      const isVideo = file.type.startsWith('video/');
      if (file.size > (isVideo ? 20 : 5) * 1024 * 1024) {
        setError(`"${file.name}" 은(는) 너무 커요. 사진 5MB · 영상 20MB까지예요.`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const item = await uploadNoticeMedia(file);
        setMedia((prev) => [...prev, item].slice(0, 10));
      } catch (e) {
        setError(adminApiErrorMessage(e, `"${file.name}" 을(를) 올리지 못했어요.`));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  const move = (i: number, d: -1 | 1) =>
    setMedia((prev) => {
      const next = [...prev];
      const j = i + d;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!title.trim()) {
      setError('제목을 입력해 주세요.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (notice) await updateAdminNotice(notice.id, { title, body, pinned, published, media });
      else await createAdminNotice({ title, body, pinned, published, media });
      onDone();
    } catch (e) {
      setError(adminApiErrorMessage(e, '저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)] ring-2 ring-primary/30">
      <label className="block text-sm font-medium text-subtle">
        제목
        <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
      </label>
      <label className="mt-3 block text-sm font-medium text-subtle">
        내용
        <textarea
          value={body}
          maxLength={4000}
          rows={8}
          onChange={(e) => setBody(e.target.value)}
          className={inputClass}
        />
      </label>
      <div className="mt-3">
        <p className="text-sm font-medium text-subtle">
          사진·영상 ({media.length}/10 · 사진 JPG·PNG·GIF·WebP 5MB · 영상 MP4 20MB)
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {media.map((m, i) => (
            <div key={`${m.url}-${i}`} className="relative h-24 w-32 overflow-hidden rounded-xl bg-muted ring-1 ring-border">
              {m.type === 'video' ? (
                <video src={resolveMediaUrl(m.url)} className="h-full w-full object-cover" muted playsInline preload="metadata" />
              ) : (
                <img src={resolveMediaUrl(m.url)} alt="" className="h-full w-full object-cover" />
              )}
              {m.type === 'video' && (
                <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] font-bold text-white">▶ 영상</span>
              )}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 px-1 py-0.5 text-[11px] text-white">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="px-1 disabled:opacity-30">
                  ◀
                </button>
                <button type="button" onClick={() => setMedia((prev) => prev.filter((_, k) => k !== i))} className="px-1 font-bold text-red-300">
                  삭제
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === media.length - 1} className="px-1 disabled:opacity-30">
                  ▶
                </button>
              </div>
            </div>
          ))}
          {media.length < 10 && (
            <label className="flex h-24 w-32 cursor-pointer flex-col items-center justify-center rounded-xl bg-muted text-sm font-semibold text-subtle ring-1 ring-dashed ring-border hover:bg-muted/70">
              {uploading > 0 ? `올리는 중… (${uploading})` : '+ 사진·영상'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="h-4 w-4" />
          맨 위 고정
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
            className="h-4 w-4"
          />
          회원에게 보이기
        </label>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold">
          취소
        </button>
        <button
          type="button"
          disabled={saving || uploading > 0}
          onClick={() => void save()}
          className="h-10 rounded-xl bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving ? '저장 중…' : '저장'}
        </button>
      </div>
    </div>
  );
}

/** 어드민 > 공지: 회원 화면 [공지] 에 나오는 글 */
export function AdminNoticesPage() {
  const [items, setItems] = useState<AdminNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await getAdminNotices());
    } catch (e) {
      setMessage(adminApiErrorMessage(e, '공지를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (n: AdminNotice) => {
    if (!window.confirm(`"${n.title}" 공지를 지울까요? 되돌릴 수 없어요.`)) return;
    try {
      await deleteAdminNotice(n.id);
      void load();
    } catch (e) {
      setMessage(adminApiErrorMessage(e, '지우지 못했습니다.'));
    }
  };

  return (
    <div className="space-y-4">
      <EmergencyNoticeCard />
      <NoticeChannelPostCard />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-subtle">
            회원 화면 위쪽 [공지] 버튼을 누르면 위에서 내려오는 창에 나와요. 로그인한 회원만 볼 수 있고, 새 공지가 있으면
            버튼에 빨간 점이 떠요.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setEditingId(null);
          }}
          className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white"
        >
          + 공지 쓰기
        </button>
      </div>
      {message && <p className="text-sm text-destructive">{message}</p>}
      {adding && (
        <NoticeEditor
          onDone={() => {
            setAdding(false);
            void load();
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">불러오는 중…</p>
      ) : items.length === 0 ? (
        <p className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground shadow-[var(--hz-shadow)]">
          아직 공지가 없어요. [+ 공지 쓰기]로 넣어 주세요.
        </p>
      ) : (
        items.map((n) =>
          editingId === n.id ? (
            <NoticeEditor
              key={n.id}
              notice={n}
              onDone={() => {
                setEditingId(null);
                void load();
              }}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <div key={n.id} className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
              <div className="flex flex-wrap items-center gap-2">
                {n.pinned && (
                  <span className="rounded-md bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-800">고정</span>
                )}
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                    n.published ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-subtle'
                  }`}
                >
                  {n.published ? '보이는 중' : '숨김'}
                </span>
                <p className="min-w-0 flex-1 text-base font-bold text-foreground">{n.title}</p>
                <span className="text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString('ko-KR')}</span>
              </div>
              {n.body && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-foreground/80">{n.body}</p>}
              {(n.media?.length ?? 0) > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  📎 사진 {n.media!.filter((m) => m.type === 'image').length} · 영상 {n.media!.filter((m) => m.type === 'video').length}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(n.id);
                    setAdding(false);
                  }}
                  className="h-9 rounded-lg bg-muted px-3 text-sm font-semibold"
                >
                  수정
                </button>
                <button
                  type="button"
                  onClick={() => void updateAdminNotice(n.id, { published: !n.published }).then(load)}
                  className="h-9 rounded-lg bg-muted px-3 text-sm font-semibold"
                >
                  {n.published ? '숨기기' : '보이기'}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(n)}
                  className="h-9 rounded-lg bg-muted px-3 text-sm font-semibold text-destructive"
                >
                  삭제
                </button>
              </div>
            </div>
          ),
        )
      )}
    </div>
  );
}


/**
 * 비상 공지 (12/17 사장님): 켜면 텔레링크를 여는 사람(회원·방문자 모두) 어느 화면이든 맨 위에 뜨고,
 * [확인]을 한 번 눌러야 닫힌다. 한 번 확인한 사람에겐 다시 안 뜬다 ("다시 확인받기"를 고르면 모두에게 다시).
 */
function EmergencyNoticeCard() {
  const [data, setData] = useState<AdminEmergencyNotice | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [button, setButton] = useState('');
  const [reshow, setReshow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const fill = (d: AdminEmergencyNotice) => {
    setData(d);
    setTitle(d.title);
    setBody(d.body);
    setLink(d.link);
    setButton(d.button);
    setReshow(false);
  };
  useEffect(() => {
    getAdminEmergencyNotice()
      .then(fill)
      .catch(() => setMsg('비상 공지를 불러오지 못했어요.'));
  }, []);
  const save = async (on: boolean) => {
    setSaving(true);
    setMsg('');
    try {
      const d = await saveAdminEmergencyNotice({ on, title, body, link, button, reshow });
      fill(d);
      setMsg(on ? '저장했어요. 다음에 텔레링크를 여는 사람부터 보여요.' : '비상 공지를 껐어요.');
    } catch (e) {
      setMsg(adminApiErrorMessage(e, '저장하지 못했어요.'));
    } finally {
      setSaving(false);
    }
  };
  const inputCls = 'mt-1 w-full rounded-xl bg-muted px-3 py-2.5 text-sm text-foreground outline-none';
  return (
    <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-bold text-foreground">
          📢 비상 공지{' '}
          {data && (
            <span className={`ml-1 rounded-md px-2 py-0.5 text-xs font-bold ${data.on ? 'bg-red-500 text-white' : 'bg-muted text-subtle'}`}>
              {data.on ? '켜짐' : '꺼짐'}
            </span>
          )}
        </p>
        {data && data.version > 0 && (
          <p className="text-xs text-muted-foreground">
            {data.version}번째 공지 · 확인한 사람 {data.acked.toLocaleString('ko-KR')}명
          </p>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        켜면 회원·방문자 모두에게 어느 화면이든 맨 위에 뜨고, [확인]을 한 번 눌러야 닫혀요. 확인한 사람에겐 다시 안 떠요.
      </p>
      <label className="mt-3 block text-sm font-medium text-subtle">
        제목
        <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="텔레링크 비상 공지 채널 안내" />
      </label>
      <label className="mt-3 block text-sm font-medium text-subtle">
        내용 <span className="text-xs text-muted-foreground">({body.length}/450)</span>
        <textarea value={body} maxLength={450} rows={4} onChange={(e) => setBody(e.target.value)} className={inputCls} placeholder="봇 주소가 바뀌면 이 채널에서 알려 드려요. 꼭 들어와 주세요." />
      </label>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-subtle">
          들어갈 채널 링크 <span className="text-xs text-muted-foreground">(없으면 비워 두기)</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} className={inputCls} placeholder="https://t.me/채널아이디" />
        </label>
        <label className="block text-sm font-medium text-subtle">
          버튼 글자
          <input value={button} maxLength={30} onChange={(e) => setButton(e.target.value)} className={inputCls} placeholder="비상 공지 채널 들어가기" />
        </label>
      </div>
      {data && data.version > 0 && (
        <label className="mt-3 flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" checked={reshow} onChange={(e) => setReshow(e.target.checked)} />
          이미 확인한 사람에게도 다시 보이기 (내용을 크게 바꿨을 때)
        </label>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" disabled={saving} onClick={() => void save(true)} className="h-10 rounded-xl bg-red-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {data?.on ? '저장' : '저장하고 켜기'}
        </button>
        {data?.on && (
          <button type="button" disabled={saving} onClick={() => void save(false)} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold text-foreground disabled:opacity-50">
            끄기
          </button>
        )}
        {msg && <span className="text-sm text-subtle">{msg}</span>}
      </div>
    </div>
  );
}


/**
 * 공지 채널(@telelink119)에 사진·글·버튼 올리기 (12/17 사장님 결정 B).
 * 글쓰기 전용 봇으로만 올린다 (서비스 봇 @telllink_bot 으로는 보내지 않음).
 */
function NoticeChannelPostCard() {
  const [status, setStatus] = useState<NoticeChannelStatus | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [buttons, setButtons] = useState<Array<{ text: string; url: string }>>([
    { text: '🔍 텔레링크 열기', url: 'https://t.me/telllink_bot' },
  ]);
  const [pin, setPin] = useState(true);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [link, setLink] = useState<string | null>(null);

  const loadStatus = useCallback(() => {
    getNoticeChannelStatus()
      .then(setStatus)
      .catch(() => setStatus({ ready: false, reason: 'error', channel: 'telelink119' }));
  }, []);
  useEffect(loadStatus, [loadStatus]);
  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const send = async () => {
    if (!armed) {
      setArmed(true);
      window.setTimeout(() => setArmed(false), 4000);
      return;
    }
    setArmed(false);
    setBusy(true);
    setMsg('');
    setLink(null);
    try {
      const r = await postToNoticeChannel({ text, buttons, pin, photo });
      setLink(r.link);
      setMsg(pin && !r.pinned ? '올렸어요. (고정은 못 했어요: 봇에 메시지 고정 권한이 필요해요)' : '채널에 올렸어요.');
    } catch (e) {
      setMsg(adminApiErrorMessage(e, '올리지 못했어요.'));
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'mt-1 w-full rounded-xl bg-muted px-3 py-2.5 text-sm text-foreground outline-none';
  const limit = photo ? 1024 : 4096;
  return (
    <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-bold text-foreground">📣 공지 채널(@telelink119)에 글 올리기</p>
        <button type="button" onClick={loadStatus} className="text-xs text-subtle underline">
          상태 다시 보기
        </button>
      </div>
      <p className="mt-1 text-xs">
        {!status ? (
          <span className="text-muted-foreground">글쓰기 봇 확인 중…</span>
        ) : status.ready ? (
          <span className="font-semibold text-emerald-600">
            ● 준비됨 · 글쓰기 봇 @{status.bot} {status.canPin ? '· 고정 가능' : '· 고정 권한 없음'}
          </span>
        ) : status.reason === 'no-token' ? (
          <span className="font-semibold text-amber-600">
            ● 글쓰기 봇 토큰이 아직 없어요. 새 봇을 만들어 서버 설정(CHANNEL_POST_BOT_TOKEN)에 넣어 주세요.
          </span>
        ) : status.reason === 'not-admin' ? (
          <span className="font-semibold text-amber-600">
            ● 글쓰기 봇 @{status.bot}이 채널 관리자가 아니거나 "메시지 올리기" 권한이 없어요.
          </span>
        ) : (
          <span className="font-semibold text-red-600">● 확인 실패: {status.reason}</span>
        )}
      </p>

      <div className="mt-3 grid gap-4 md:grid-cols-[1fr_260px]">
        <div>
          <label className="block text-sm font-medium text-subtle">
            사진 <span className="text-xs text-muted-foreground">(JPG·PNG·WebP, 10MB 까지 · 없으면 글만)</span>
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <label className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white">
              📷 사진 고르기
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
            {photo ? (
              <>
                <span className="text-sm text-foreground">{photo.name}</span>
                <button type="button" onClick={() => setPhoto(null)} className="rounded-lg bg-muted px-2.5 py-1 text-xs">
                  빼기
                </button>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">아직 고른 사진이 없어요</span>
            )}
          </div>
          <label className="mt-3 block text-sm font-medium text-subtle">
            글 <span className="text-xs text-muted-foreground">({text.length.toLocaleString('ko-KR')}/{limit.toLocaleString('ko-KR')})</span>
            <textarea value={text} maxLength={limit} rows={5} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="텔레링크 채널 방문을 환영합니다. 텔레링크 변동이 있을 시 이 채널에서 알려 드려요." />
          </label>
          <p className="mt-3 text-sm font-medium text-subtle">버튼 (글 아래 파란 버튼, 4개까지)</p>
          {buttons.map((b, i) => (
            <div key={i} className="mt-1.5 flex gap-2">
              <input
                value={b.text}
                maxLength={40}
                onChange={(e) => setButtons((prev) => prev.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                className={`${inputCls} !mt-0 !w-[38%] shrink-0`}
                placeholder="버튼 글자"
              />
              <input
                value={b.url}
                onChange={(e) => setButtons((prev) => prev.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                className={`${inputCls} !mt-0 min-w-0 flex-1`}
                placeholder="https://t.me/…"
              />
              <button type="button" onClick={() => setButtons((prev) => prev.filter((_, j) => j !== i))} className="shrink-0 rounded-xl bg-muted px-3 text-sm">
                빼기
              </button>
            </div>
          ))}
          {buttons.length < 4 && (
            <button type="button" onClick={() => setButtons((prev) => [...prev, { text: '', url: '' }])} className="mt-2 text-sm font-semibold text-primary">
              + 버튼 추가
            </button>
          )}
          <label className="mt-3 flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />
            올린 뒤 채널 맨 위에 고정하기
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !status?.ready}
              onClick={() => void send()}
              className={`h-10 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50 ${armed ? 'bg-red-600' : 'bg-primary'}`}
            >
              {busy ? '올리는 중…' : armed ? '한 번 더 누르면 채널에 올라가요' : '채널에 올리기'}
            </button>
            {msg && <span className="text-sm text-subtle">{msg}</span>}
            {link && (
              <a href={link} target="_blank" rel="noreferrer" className="text-sm font-semibold text-primary underline">
                올라간 글 보기
              </a>
            )}
          </div>
        </div>
        {/* 미리보기 (텔레그램 채널 글 모양) */}
        <div className="rounded-2xl bg-[#7fa868]/30 p-3">
          <p className="mb-2 text-xs text-muted-foreground">미리보기</p>
          <div className="overflow-hidden rounded-xl bg-white text-[13px] text-black shadow">
            <p className="px-3 pt-2 text-[12px] font-bold text-[#3a8fd6]">TeleLink 채널</p>
            {preview && <img src={preview} alt="" className="mt-1.5 w-full" />}
            {text && <p className="whitespace-pre-line break-words px-3 py-2">{text}</p>}
          </div>
          {buttons
            .filter((b) => b.text)
            .map((b, i) => (
              <div key={i} className="mt-1 rounded-lg bg-black/25 py-2 text-center text-[13px] font-semibold text-white">
                {b.text}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
