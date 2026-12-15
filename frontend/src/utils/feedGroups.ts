/** 홈 피드 필터용 큰 분류 6개 (사장님 결정 12/9). 고르면 그 안의 카테고리 글이 모두 나온다 */
export const FEED_GROUPS: { id: string; label: string; emoji: string; categories: string[] }[] = [
  { id: 'money', label: '돈·투자', emoji: '💰', categories: ['암호화폐', '경제', '대출'] },
  { id: 'trade', label: '거래·홍보', emoji: '🛒', categories: ['홍보', '계정거래', '계정매입', '쇼핑', '구인구직'] },
  { id: 'info', label: '정보·지식', emoji: '📰', categories: ['뉴스', '기술', '교육', '육아'] },
  { id: 'fun', label: '취미·즐길거리', emoji: '🎮', categories: ['엔터테인먼트', '음악', '게임', '웹툰', '스포츠'] },
  { id: 'community', label: '커뮤니티·소통', emoji: '💬', categories: ['커뮤니티', '소통방', '박제방', '기타'] },
  { id: 'adult', label: '성인·베팅', emoji: '🔞', categories: ['카지노', '유흥', '성인'] },
];

/** 고른 큰 분류 → 카테고리 목록 */
export function groupsToCategories(groupIds: string[]): string[] {
  return FEED_GROUPS.filter((g) => groupIds.includes(g.id)).flatMap((g) => g.categories);
}

/** 저장된 카테고리 → 고른 큰 분류 (그 분류의 카테고리가 하나라도 있으면 고른 것으로) */
export function categoriesToGroups(categories: string[]): string[] {
  const set = new Set(categories);
  return FEED_GROUPS.filter((g) => g.categories.some((c) => set.has(c))).map((g) => g.id);
}

/** 화면 표시용 이름 (예: "돈·투자 외 1") */
export function feedGroupLabel(categories: string[]): string {
  const ids = categoriesToGroups(categories);
  const names = FEED_GROUPS.filter((g) => ids.includes(g.id)).map((g) => g.label);
  if (!names.length) return '';
  return names.length === 1 ? names[0] : `${names[0]} 외 ${names.length - 1}`;
}

/** 큰 분류별 카드 색 (검색 결과 카드 구분용) */
export const FEED_GROUP_COLORS: Record<string, string> = {
  money: '#f5b301',
  trade: '#ff8a3d',
  info: '#2aabee',
  fun: '#a970ff',
  community: '#22c55e',
  adult: '#ff4d6d',
  // 그 밖의 분류: 회색이면 "안 고른 칸"과 헷갈려서 민트색 (12/16)
  etc: '#19d3c5',
};

/** 카테고리 → 큰 분류 색 (큰 분류에 없는 카테고리는 '그 밖의 분류' 민트색) */
export function categoryGroupColor(category: string | null | undefined): string {
  const g = FEED_GROUPS.find((x) => x.categories.includes(category ?? ''));
  return g ? FEED_GROUP_COLORS[g.id] : FEED_GROUP_COLORS.etc;
}
