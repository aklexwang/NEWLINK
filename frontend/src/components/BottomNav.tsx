import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { getRewardPolicy } from '../api/rewards';
import { useAuth } from '../providers/AuthProvider';
import { notifyUser, useTelegram } from '../hooks/useTelegram';
import { openLoginPrompt } from '../utils/loginPrompt';
import { openSideDrawer, useSideDrawer } from '../utils/sideDrawer';
import { isStarsTestHost, useStars } from '../utils/starStore';

/** 아래 메뉴 한 칸: 아이콘 + 아래 글자. 고른 칸은 보라색 + 채운 아이콘 */
const itemClass = (active: boolean) =>
  `flex flex-1 flex-col items-center justify-center gap-0.5 ${active ? 'text-white' : 'text-nl-muted'}`;

function NavLabel({ children, active }: { children: string; active: boolean }) {
  return <span className={`text-[10.5px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>{children}</span>;
}

type NavIconName = 'home' | 'categories' | 'favorites' | 'submit' | 'my' | 'star';

function NavIcon(props: { name: NavIconName; active: boolean }) {
  return props.active ? (
    <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full border-[1.5px] border-white">
      <NavGlyph {...props} />
    </span>
  ) : (
    <NavGlyph {...props} />
  );
}

function NavGlyph({ name, active }: { name: NavIconName; active: boolean }) {
  const common = {
    viewBox: '0 0 24 24',
    className: active ? 'h-[14px] w-[14px]' : 'h-[21px] w-[21px]',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'home') {
    return (
      <svg {...common} fill="none">
        <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (name === 'categories') {
    return (
      <svg {...common} fill="none">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (name === 'my') {
    return (
      <svg {...common} fill="none">
        <circle cx="12" cy="12" r="9.2" />
        <circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === 'star') {
    // 12/30: 텔레그램 스타와 헷갈려서 초승달로
    return (
      <svg {...common} fill="none">
        <path d="M20.5 15.2A8.6 8.6 0 0 1 9.3 3.9a8.6 8.6 0 1 0 11.2 11.3z" />
      </svg>
    );
  }
  if (name === 'favorites') {
    // 12/28: 달맞이 표시와 헷갈려서 압정(핀) 모양으로 바꿈
    return (
      <svg {...common} fill="none">
        <path d="M12 21v-6.2M8 3.6h8l-1 5.3 2.6 3.2a1 1 0 0 1-.8 1.6H7.2a1 1 0 0 1-.8-1.6L9 8.9z" />
      </svg>
    );
  }
  return (
    <svg {...common} fill="none">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, status: authStatus } = useAuth();
  const { webApp, isLocalBrowser } = useTelegram();
  const notify = (message: string) => notifyUser(webApp, isLocalBrowser, message);

  const isLoggedIn = authStatus === 'authenticated' && Boolean(user);
  const hasWallet = Boolean(user?.isRegistered && user.tonWalletAddress);
  const [requireWallet, setRequireWallet] = useState(true);

  useEffect(() => {
    void getRewardPolicy()
      .then((policy) => setRequireWallet(policy.requireWallet))
      .catch(() => setRequireWallet(true));
  }, []);
  const drawer = useSideDrawer();
  const isHomeActive = location.pathname === '/' && !drawer;
  const isSubmitActive = drawer?.kind === 'submit' || (location.pathname === '/submit' && !drawer);
  const isFavoritesActive = location.pathname === '/favorites';
  const isCategoriesActive = location.pathname.startsWith('/categories');
  const isMyActive = drawer?.kind === 'my' || (location.pathname.startsWith('/my') && !drawer);
  const isStarActive = location.pathname.startsWith('/stars') && !drawer;
  // 달 기능은 시험 중 — umbra 주소에서만 칸이 생긴다. 로그아웃이어도 보이고,
  // 눌렀을 때 로그인 안내가 뜬다 (12/30)
  const stars = useStars();
  const showStars = Boolean(stars?.enabled) || isStarsTestHost();

  const handleSubmitClick = (e: React.MouseEvent) => {
    e.preventDefault();

    if (authStatus === 'loading') return;

    // 제보하기·내정보는 옆에서 펼쳐지는 판으로 (12/14)
    if (!isLoggedIn) {
      notify('제보하기는 로그인후 가능합니다');
      openSideDrawer('my');
      return;
    }

    if (requireWallet && !hasWallet) {
      notify('제보하려면 텔레그램 Wallet 연결이 필요합니다.');
      openSideDrawer('submit', { requireWallet: true });
      return;
    }

    openSideDrawer('submit');
  };

  const handleFavoritesClick = (e: React.MouseEvent) => {
    e.preventDefault();

    if (authStatus === 'loading') return;

    if (!isLoggedIn) {
      openLoginPrompt({
        reason: '로그인하면 즐겨찾기한 방을 모아 볼 수 있어요',
        onSuccess: () => navigate('/favorites'),
      });
      return;
    }

    navigate('/favorites');
  };

  return (
    <nav data-bottom-nav className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg border-t border-nl-line bg-nl-bg/95 backdrop-blur-md pb-[var(--nl-sab)]">
      <div className="flex h-[60px] items-stretch">
        <NavLink
          to="/"
          end
          aria-label="홈"
          className={() => itemClass(isHomeActive)}
          onClick={(e) => {
            if (location.pathname === '/') {
              e.preventDefault();
              navigate('/', { replace: true, state: { homeResetAt: Date.now() } });
            }
          }}
        >
          <NavIcon name="home" active={isHomeActive} />
          <NavLabel active={isHomeActive}>홈</NavLabel>
        </NavLink>
        <NavLink
          to="/categories"
          aria-label="카테고리"
          className={() => itemClass(isCategoriesActive)}
        >
          <NavIcon name="categories" active={isCategoriesActive} />
          <NavLabel active={isCategoriesActive}>카테고리</NavLabel>
        </NavLink>
        <a
          href="/favorites"
          onClick={handleFavoritesClick}
          aria-label="즐겨찾기"
          className={itemClass(isFavoritesActive)}
        >
          <NavIcon name="favorites" active={isFavoritesActive} />
          <NavLabel active={isFavoritesActive}>즐겨찾기</NavLabel>
        </a>
        {showStars && (
          <NavLink to="/stars" aria-label="달맞이" className={() => itemClass(isStarActive)}>
            <NavIcon name="star" active={isStarActive} />
            <NavLabel active={isStarActive}>달맞이</NavLabel>
          </NavLink>
        )}
        <a
          href="/submit"
          onClick={handleSubmitClick}
          aria-label="제보"
          className={itemClass(isSubmitActive)}
        >
          <NavIcon name="submit" active={isSubmitActive} />
          <NavLabel active={isSubmitActive}>제보하기</NavLabel>
        </a>
        <a
          href="/my"
          aria-label="내정보"
          className={itemClass(isMyActive)}
          onClick={(e) => {
            e.preventDefault();
            openSideDrawer('my');
          }}
        >
          <NavIcon name="my" active={isMyActive} />
          <NavLabel active={isMyActive}>내정보</NavLabel>
        </a>
      </div>
    </nav>
  );
}
