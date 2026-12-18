import { apiClient } from './client';
import { getAdminAuthHeaders } from '../utils/adminAccess';

/** 공지 첨부: 사진·영상 */
export type NoticeMedia = { url: string; type: 'image' | 'video' };

export type NoticeItem = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  media?: NoticeMedia[];
  createdAt: string;
};

export type AdminNotice = NoticeItem & { published: boolean; updatedAt: string };

/** 회원 공지 (로그인한 회원) */
export async function getNotices(): Promise<NoticeItem[]> {
  const { data } = await apiClient.get<NoticeItem[]>('/notices');
  return Array.isArray(data) ? data : [];
}

export async function getAdminNotices(): Promise<AdminNotice[]> {
  const { data } = await apiClient.get<AdminNotice[]>('/admin/notices', { headers: getAdminAuthHeaders() });
  return Array.isArray(data) ? data : [];
}

export async function createAdminNotice(input: {
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  media?: NoticeMedia[];
}): Promise<void> {
  await apiClient.post('/admin/notices', input, { headers: getAdminAuthHeaders() });
}

export async function updateAdminNotice(
  id: string,
  input: Partial<{ title: string; body: string; pinned: boolean; published: boolean; media: NoticeMedia[] }>,
): Promise<void> {
  await apiClient.patch(`/admin/notices/${id}`, input, { headers: getAdminAuthHeaders() });
}

export async function deleteAdminNotice(id: string): Promise<void> {
  await apiClient.delete(`/admin/notices/${id}`, { headers: getAdminAuthHeaders() });
}

/** 공지 첨부 올리기 (사진 5MB · 영상 20MB) → 저장된 주소 */
export async function uploadNoticeMedia(file: File): Promise<NoticeMedia> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post<NoticeMedia>('/admin/notices/media', form, {
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'multipart/form-data' },
    timeout: 120_000,
  });
  return data;
}

/** 비상 공지 (12/17): 텔레링크를 연 사람 누구나, 한 번 [확인] 누르면 다시 안 뜸 */
export type EmergencyNotice = {
  version: number;
  title: string;
  body: string;
  link: string | null;
  button: string | null;
};

export async function getEmergencyNotice(): Promise<EmergencyNotice | null> {
  const { data } = await apiClient.get<{ notice: EmergencyNotice | null }>('/emergency-notice');
  return data?.notice ?? null;
}

export async function ackEmergencyNotice(version: number) {
  await apiClient.post('/emergency-notice/ack', { version });
}

export type AdminEmergencyNotice = {
  on: boolean;
  version: number;
  title: string;
  body: string;
  link: string;
  button: string;
  acked: number;
};

export async function getAdminEmergencyNotice(): Promise<AdminEmergencyNotice> {
  const { data } = await apiClient.get<AdminEmergencyNotice>('/admin/emergency-notice', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function saveAdminEmergencyNotice(input: {
  on: boolean;
  title: string;
  body: string;
  link: string;
  button: string;
  reshow: boolean;
}): Promise<AdminEmergencyNotice> {
  const { data } = await apiClient.put<AdminEmergencyNotice>('/admin/emergency-notice', input, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

/** 공지 채널(@telelink119) 글 올리기 (12/17, 글쓰기 전용 봇) */
export type NoticeChannelStatus = {
  ready: boolean;
  reason: string | null;
  bot?: string | null;
  canPin?: boolean;
  channel: string;
};

export async function getNoticeChannelStatus(): Promise<NoticeChannelStatus> {
  const { data } = await apiClient.get<NoticeChannelStatus>('/admin/notice-channel/status', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function postToNoticeChannel(input: {
  text: string;
  buttons: Array<{ text: string; url: string }>;
  pin: boolean;
  photo: File | null;
}): Promise<{ ok: boolean; pinned: boolean; link: string }> {
  const form = new FormData();
  form.append('text', input.text);
  form.append('buttons', JSON.stringify(input.buttons));
  form.append('pin', input.pin ? '1' : '0');
  if (input.photo) form.append('photo', input.photo);
  // 기본 JSON 헤더면 axios 가 FormData 를 JSON 으로 바꿔 사진이 빠진다 → multipart 로
  const { data } = await apiClient.post('/admin/notice-channel/post', form, {
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  });
  return data as { ok: boolean; pinned: boolean; link: string };
}
