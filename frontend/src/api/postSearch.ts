import { apiClient } from './client';

export type PostSearchItem = {
  kind: 'channel' | 'group';
  channel: {
    id: string;
    title: string;
    /** 사칭 주의 (12/16) */
    impersonation?: boolean;
    username: string | null;
    link: string;
    linkType: string;
    category: string;
    avatarUrl: string | null;
    memberCount: number | null;
  };
  messageId: number;
  postedAt: string;
  views: number | null;
  snippet: string;
  url: string;
};

export type PostSearchResult = {
  items: PostSearchItem[];
  nextBefore: string | null;
  tookMs: number;
  blocked?: boolean;
};

/** 글 검색 (사람 이름·단어). 로그인한 회원만, 2글자 이상 (2글자는 최근 90일) */
export async function searchPosts(q: string, before?: string | null): Promise<PostSearchResult> {
  const { data } = await apiClient.get<PostSearchResult>('/search/posts', {
    params: { q, ...(before ? { before } : {}) },
  });
  return data;
}

export const POST_SEARCH_MIN_CHARS = 2;

export function postQueryLength(q: string): number {
  return [...q.replace(/\s/g, '')].length;
}

/** 검색 결과 "글내용" 탭 숫자 (2글자 미만이면 null). cap 이상이면 '999+' 로 보여 준다 */
export async function countPosts(q: string): Promise<{ count: number | null; cap: number }> {
  const { data } = await apiClient.get<{ count: number | null; cap: number }>('/search/posts/count', {
    params: { q },
  });
  return data;
}
