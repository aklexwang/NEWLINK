import { useEffect, useState } from 'react';
import { getBanners, type PublicBanner } from '../api/ads';
import { BannerCarousel } from './BannerCarousel';

type BannerData = { rotateSeconds: number; banners: PublicBanner[] };
/** 홈 탭(피드·랭킹·급상승·그룹·주간 변화)을 오가도 다시 받지 않게 1분 기억 */
let cached: { at: number; data: BannerData } | null = null;
function freshCached() {
  return cached && Date.now() - cached.at < 60_000 ? cached : null;
}

/** 홈 배너 광고: 홈 위 탭 어느 화면에서든 맨 위에 같은 배너 */
export function HomeBanner({ className = 'px-4 pt-3 pb-1' }: { className?: string }) {
  const [data, setData] = useState<BannerData | null>(() => freshCached()?.data ?? null);
  useEffect(() => {
    if (freshCached()) return;
    let alive = true;
    getBanners()
      .then((d) => {
        cached = { at: Date.now(), data: d };
        if (alive) setData(d);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!data || data.banners.length === 0) return null;
  return (
    <div className={className}>
      <BannerCarousel banners={data.banners} rotateSeconds={data.rotateSeconds} />
    </div>
  );
}
