import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../api/client';
import { PopupBody } from '../../components/AppPopup';
import { getAdminAuthHeaders } from '../../utils/adminAccess';
import { useToast } from '../../providers/ToastProvider';
import type { AppPopupItem } from '../../components/AppPopup';

interface PopupRow extends AppPopupItem {
  name: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

const card = 'rounded-2xl border border-nl-line bg-nl-card p-4';
const label = 'text-[12px] font-bold text-nl-muted';
const input =
  'mt-1 w-full rounded-lg border border-nl-line bg-nl-elev px-3 py-2 text-[14px] text-nl-text outline-none';
const btn =
  'rounded-lg bg-[#9cc4ee] px-3 py-2 text-[13px] font-bold text-[#0f1d30] disabled:opacity-40';
const btnGhost = 'rounded-lg border border-nl-line px-3 py-2 text-[13px] font-bold text-nl-text';

/** datetime-local 값으로 */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY = {
  design: 'plain' as 'plain' | 'newyear2027',
  name: '',
  title: '',
  body: '',
  buttonText: '확인',
  linkUrl: '',
  startsAt: '',
  endsAt: '',
};

/** 팝업 관리 (12/30 사장님 요청) */
export function AdminPopupsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<PopupRow[]>([]);
  const [form, setForm] = useState({ ...EMPTY });
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(() => {
    void apiClient
      .get<{ items: PopupRow[] }>('/admin/popups', { headers: getAdminAuthHeaders() })
      .then(({ data }) => setItems(data.items))
      .catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  const missing = [
    form.name.trim() ? '' : '이름',
    form.startsAt.length >= 16 ? '' : '시작',
    form.endsAt.length >= 16 ? '' : '종료',
  ].filter(Boolean);

  const save = async () => {
    const body = {
      ...form,
      title: form.title || null,
      body: form.body || null,
      linkUrl: form.linkUrl || null,
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: new Date(form.endsAt).toISOString(),
    };
    try {
      if (editId)
        await apiClient.patch(`/admin/popups/${editId}`, body, {
          headers: getAdminAuthHeaders(),
        });
      else await apiClient.post('/admin/popups', body, { headers: getAdminAuthHeaders() });
      setForm({ ...EMPTY });
      setEditId(null);
      load();
      showToast(editId ? '고쳤어요' : '만들었어요');
    } catch {
      showToast('저장하지 못했어요');
    }
  };

  const toggle = async (row: PopupRow) => {
    try {
      await apiClient.patch(
        `/admin/popups/${row.id}`,
        { isActive: !row.isActive },
        { headers: getAdminAuthHeaders() },
      );
      load();
    } catch {
      showToast('바꾸지 못했어요');
    }
  };

  const nowState = (row: PopupRow) => {
    const now = Date.now();
    const s = new Date(row.startsAt).getTime();
    const e = new Date(row.endsAt).getTime();
    if (!row.isActive) return { text: '꺼짐', cls: 'bg-nl-elev text-nl-muted' };
    if (now < s) return { text: '대기중', cls: 'bg-amber-400/15 text-amber-400' };
    if (now > e) return { text: '끝남', cls: 'bg-nl-elev text-nl-muted' };
    return { text: '뜨는 중', cls: 'bg-emerald-400/15 text-emerald-400' };
  };

  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-[20px] font-extrabold text-nl-text">팝업 관리</h1>
        <p className="mt-1 text-[12.5px] text-nl-muted">
          정한 기간에 회원앱에서 한 번 뜹니다. 회원이 [확인]을 누르면 그 기기에서는 다시 안 뜹니다.
        </p>
      </div>

      <div className={card}>
        <h2 className="text-[15px] font-bold text-nl-text">
          {editId ? '팝업 고치기' : '새 팝업 만들기'}
        </h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div>
            <span className={label}>이름 (어드민에서만 보임)</span>
            <input
              className={input}
              placeholder="2027 새해 인사"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <span className={label}>생김새</span>
            <select
              className={input}
              value={form.design}
              onChange={(e) =>
                setForm({ ...form, design: e.target.value as 'plain' | 'newyear2027' })
              }
            >
              <option value="plain">단정한 카드</option>
              <option value="newyear2027">2027 새해 (해돋이 · 붉은 양)</option>
            </select>
          </div>
          <div>
            <span className={label}>
              제목 {form.design === 'newyear2027' && '(새해 디자인에서는 큰 숫자 자리)'}
            </span>
            <input
              className={input}
              placeholder={form.design === 'newyear2027' ? '2027' : '공지'}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <span className={label}>버튼 글자</span>
            <input
              className={input}
              value={form.buttonText}
              onChange={(e) => setForm({ ...form, buttonText: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <span className={label}>내용 (줄바꿈 그대로 나옵니다)</span>
            <textarea
              className={`${input} h-20`}
              placeholder={'새해 첫 해가 떴습니다.\n올 한 해도 텔레링크와 함께해요.'}
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <span className={label}>누르면 갈 곳 (비우면 그냥 닫힘)</span>
            <input
              className={input}
              placeholder="/stars 또는 https://..."
              value={form.linkUrl}
              onChange={(e) => setForm({ ...form, linkUrl: e.target.value })}
            />
          </div>
          <div>
            <span className={label}>시작</span>
            <input
              type="datetime-local"
              className={input}
              value={form.startsAt}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            />
          </div>
          <div>
            <span className={label}>종료</span>
            <input
              type="datetime-local"
              className={input}
              value={form.endsAt}
              onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            />
          </div>
        </div>
        {/* 1/1 사장님: 만들기·고치기 화면에서 회원에게 보일 모습 그대로 미리 보기 */}
        <div className="mt-4">
          <span className={label}>미리보기 (회원 화면 그대로)</span>
          <div className="mt-1.5 flex justify-center rounded-2xl bg-[#0C141F] p-5">
            <div className="w-full max-w-[340px]">
              <PopupBody
                item={{
                  id: 'preview',
                  design: form.design,
                  title: form.title || null,
                  body: form.body || null,
                  buttonText: form.buttonText || '확인',
                  linkUrl: form.linkUrl || null,
                }}
                onClose={() => undefined}
              />
            </div>
          </div>
          <p className="mt-1.5 text-[12px] text-nl-muted">
            글을 고치면 바로 따라 바뀝니다. 여기 버튼을 눌러도 아무 일도 일어나지 않아요.
          </p>
        </div>
        {missing.length > 0 && (
          <p className="mt-2 text-[12.5px] font-bold text-rose-400">
            아직 안 넣은 것: {missing.join(' · ')}
          </p>
        )}
        <div className="mt-3 flex gap-1.5">
          <button type="button" className={btn} disabled={missing.length > 0} onClick={() => void save()}>
            {editId ? '고치기' : '만들기'}
          </button>
          <button
            type="button"
            className={btnGhost}
            onClick={() => {
              setForm({
                ...form,
                design: 'newyear2027',
                name: form.name || '2027 새해 인사',
                title: '2027',
                body: '새해 첫 해가 떴습니다.\n올 한 해도 텔레링크와 함께해요.',
                buttonText: '확인',
                startsAt: toLocalInput(new Date(2027, 0, 1, 0, 0)),
                endsAt: toLocalInput(new Date(2027, 0, 3, 23, 59)),
              });
            }}
          >
            새해 팝업으로 채우기
          </button>
          {editId && (
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setEditId(null);
                setForm({ ...EMPTY });
              }}
            >
              그만두기
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {items.map((row) => {
          const st = nowState(row);
          return (
            <div key={row.id} className={card}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14.5px] font-bold text-nl-text">{row.name}</p>
                  <p className="mt-1 text-[12px] text-nl-muted">
                    {row.design === 'newyear2027' ? '2027 새해' : '단정한 카드'} ·{' '}
                    {new Date(row.startsAt).toLocaleString('ko-KR')} ~{' '}
                    {new Date(row.endsAt).toLocaleString('ko-KR')}
                  </p>
                  {row.title && <p className="mt-1 text-[12.5px] text-nl-text">{row.title}</p>}
                </div>
                <span className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${st.cls}`}>
                  {st.text}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button type="button" className={btnGhost} onClick={() => void toggle(row)}>
                  {row.isActive ? '끄기' : '켜기'}
                </button>
                <button
                  type="button"
                  className={btnGhost}
                  onClick={() => {
                    setEditId(row.id);
                    setForm({
                      design: row.design,
                      name: row.name,
                      title: row.title ?? '',
                      body: row.body ?? '',
                      buttonText: row.buttonText,
                      linkUrl: row.linkUrl ?? '',
                      startsAt: toLocalInput(new Date(row.startsAt)),
                      endsAt: toLocalInput(new Date(row.endsAt)),
                    });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  고치기
                </button>
                <button
                  type="button"
                  className={btnGhost}
                  onClick={() => {
                    if (confirmId !== row.id) {
                      setConfirmId(row.id);
                      showToast('한 번 더 누르면 지웁니다');
                      return;
                    }
                    void apiClient
                      .delete(`/admin/popups/${row.id}`, { headers: getAdminAuthHeaders() })
                      .then(() => {
                        setConfirmId(null);
                        load();
                      })
                      .catch(() => showToast('지우지 못했어요'));
                  }}
                >
                  {confirmId === row.id ? '한 번 더 누르면 삭제' : '지우기'}
                </button>
              </div>
            </div>
          );
        })}
        {!items.length && (
          <p className="py-8 text-center text-[13px] text-nl-muted">아직 만든 팝업이 없어요</p>
        )}
      </div>
    </div>
  );
}

export default AdminPopupsPage;
