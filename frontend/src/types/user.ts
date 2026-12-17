export interface AppUser {
  telegramId: number;
  firstName: string | null;
  username: string | null;
  tonWalletAddress: string | null;
  isRegistered: boolean;
  isBlocked?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminUser extends AppUser {
  /** 가입할 때 공지 채널(@telelink119) 입장 확인 시각 (12/17) */
  noticeChannelJoinedAt?: string | null;
  submissionCount: number;
  visitCount?: number;
  visitDays?: number;
  lastVisitAt?: string | null;
  isBlocked: boolean;
  /** 광고회원(광고문의로 텔레그램 광고를 하는 회원) */
  isAdvertiser?: boolean;
  /** 광고회원의 광고 요약 */
  adSummary?: { ads: number; live: number; paidUsdt: number };
  walletKind?: string | null;
  payoutCount?: number;
  payoutTon?: number;
  payoutUsdt?: number;
  payoutStars?: number;
  /** 최근 7일 채널 상세 하루 상한(100) 초과 기록 */
  detailOveruse?: { count: number; lastAt: string } | null;
}