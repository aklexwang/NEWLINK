/** 새로 가입하는 사람: 비상 공지 채널(@telelink119)에 먼저 들어와야 가입된다 (12/17) */
export const CHANNEL_JOIN_EVENT = 'nl:channel-join-required';
export const NOTICE_CHANNEL_LINK = 'https://t.me/telelink119';

export function isChannelJoinRequired(error: unknown): boolean {
  const data = (error as { response?: { data?: { code?: string; message?: { code?: string } } } })?.response?.data;
  return data?.code === 'channel_join_required' || data?.message?.code === 'channel_join_required';
}

export function openChannelJoinSheet() {
  window.dispatchEvent(new CustomEvent(CHANNEL_JOIN_EVENT));
}
