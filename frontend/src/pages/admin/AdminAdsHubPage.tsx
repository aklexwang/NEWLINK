import { useSearchParams } from 'react-router-dom';
import { AdminBannerAdsPage } from './AdminBannerAdsPage';
import { AdminRankAdsPage } from './AdminRankAdsPage';
import { AdminTextAdsPage } from './AdminTextAdsPage';
import { AdminAdInquiriesPage } from './AdminAdInquiriesPage';

const TABS = [
  { id: 'banner', label: '🖼️ 배너 광고', desc: '회원 홈 맨 위 배너 · 초 단위 판매' },
  { id: 'category', label: '🗂️ 카테고리 배너 광고', desc: '카테고리 화면 얇은 배너 · 초 단위 판매' },
  { id: 'text', label: '💬 한 줄 광고', desc: '홈 검색창 아래 흐르는 한 줄 · 하나만' },
  { id: 'rooms', label: '📢 텔레그램방 광고', desc: '카테고리 목록 1~5위 자리' },
  { id: 'inquiry', label: '📨 광고문의', desc: '회원이 앱 안에서 남긴 광고문의' },
] as const;

/** 어드민 > 광고 관리: 배너 광고 / 카테고리 배너 광고 / 한 줄 광고 / 텔레그램방 광고 */
export function AdminAdsHubPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab = raw === 'rooms' || raw === 'category' || raw === 'text' || raw === 'inquiry' ? raw : 'banner';

  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setParams(item.id === 'banner' ? {} : { tab: item.id }, { replace: true })}
              className={`rounded-2xl px-6 py-5 text-left shadow-[var(--hz-shadow)] transition-colors ${
                active ? 'bg-primary text-white' : 'bg-card text-foreground hover:bg-muted'
              }`}
            >
              <p className="text-lg font-bold">{item.label}</p>
              <p className={`mt-1 text-sm ${active ? 'text-white/80' : 'text-subtle'}`}>{item.desc}</p>
            </button>
          );
        })}
      </div>
      {tab === 'banner' ? (
        <AdminBannerAdsPage key="home" mode="home" />
      ) : tab === 'category' ? (
        <AdminBannerAdsPage key="category" mode="category" />
      ) : tab === 'text' ? (
        <AdminTextAdsPage />
      ) : tab === 'inquiry' ? (
        <AdminAdInquiriesPage />
      ) : (
        <AdminRankAdsPage />
      )}
    </div>
  );
}
