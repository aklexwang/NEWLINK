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
