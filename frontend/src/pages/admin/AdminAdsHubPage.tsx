import { useSearchParams } from 'react-router-dom';
import { AdminBannerAdsPage } from './AdminBannerAdsPage';
import { AdminRankAdsPage } from './AdminRankAdsPage';
import { AdminTextAdsPage } from './AdminTextAdsPage';
import { AdminFeedAdsPage } from './AdminFeedAdsPage';

const TABS = [
  { id: 'banner', label: '🖼️ 배너 광고', desc: '회원 홈 맨 위 배너 · 초 단위 판매' },
  { id: 'category', label: '🗂️ 카테고리 배너 광고', desc: '카테고리 화면 얇은 배너 · 초 단위 판매' },
  { id: 'favorites', label: '⭐ 즐겨찾기 배너 광고', desc: '즐겨찾기 화면 맨 위 · 초 단위 판매' },
  { id: 'search', label: '🔍 검색 결과 배너 광고', desc: '홈에서 검색했을 때 맨 위 · 검색어별로 고를 수 있음' },
  { id: 'stars', label: '🌟 별놀이 배너 광고', desc: '별놀이 화면 맨 위 · 초 단위 판매 (umbra 시험)' },
  { id: 'text', label: '💬 한 줄 광고', desc: '홈 검색창 아래 흐르는 한 줄 · 하나만' },
  { id: 'feed', label: '🧩 피드 광고', desc: '홈 피드 글 사이 (5·10·15번째…)' },
  { id: 'rooms', label: '📢 텔레그램방 광고', desc: '카테고리 목록 1~5위 자리' },
] as const;

/** 어드민 > 광고 관리: 배너 광고 / 카테고리 배너 광고 / 한 줄 광고 / 피드 광고 / 텔레그램방 광고 */
export function AdminAdsHubPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab =
    raw === 'rooms' ||
    raw === 'category' ||
    raw === 'favorites' ||
    raw === 'search' ||
    raw === 'stars' ||
    raw === 'text' ||
    raw === 'feed'
      ? raw
      : 'banner';

  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
      ) : tab === 'favorites' ? (
        <AdminBannerAdsPage key="favorites" mode="favorites" />
      ) : tab === 'search' ? (
        <AdminBannerAdsPage key="search" mode="search" />
      ) : tab === 'stars' ? (
        <AdminBannerAdsPage key="stars" mode="stars" />
      ) : tab === 'text' ? (
        <AdminTextAdsPage />
      ) : tab === 'feed' ? (
        <AdminFeedAdsPage />

      ) : (
        <AdminRankAdsPage />
      )}
    </div>
  );
}
