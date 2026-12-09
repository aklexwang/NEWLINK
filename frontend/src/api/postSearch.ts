import { apiClient } from './client';

export type PostSearchItem = {
  kind: 'channel' | 'group';
  channel: {
    id: string;
    title: string;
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

/** 글 검색 (사람 이름·단어). 로그인한 회원만, 3글자 이상 */
export async function searchPosts(q: string, before?: string | null): Promise<PostSearchResult> {
  const { data } = await apiClient.get<PostSearchResult>('/search/posts', {
    params: { q, ...(before ? { before } : {}) },
  });
  return data;
}

export const POST_SEARCH_MIN_CHARS = 3;

export function postQueryLength(q: string): number {
  return [...q.replace(/\s/g, '')].length;
}
