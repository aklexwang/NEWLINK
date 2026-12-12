/** 요일마다 무지개 색 (한국 시간 기준): 월 빨 · 화 주 · 수 노 · 목 초 · 금 파 · 토 남 · 일 보 */
const DAY_RAINBOW: Record<number, { name: string; main: string; light: string; text: string }> = {
  1: { name: '빨강', main: '#ff3b3b', light: '#ff9a9a', text: '#ffffff' },
  2: { name: '주황', main: '#ff8a1f', light: '#ffc27a', text: '#ffffff' },
  3: { name: '노랑', main: '#ffd21f', light: '#fff08a', text: '#1a1a1a' },
  4: { name: '초록', main: '#22c55e', light: '#8ff0b0', text: '#ffffff' },
  5: { name: '파랑', main: '#1e90ff', light: '#8cc8ff', text: '#ffffff' },
  6: { name: '남색', main: '#3f4bff', light: '#9aa2ff', text: '#ffffff' },
  0: { name: '보라', main: '#a855f7', light: '#d8b4fe', text: '#ffffff' },
};

export function kstWeekday(now = Date.now()): number {
  return new Date(now + 9 * 3_600_000).getUTCDay();
}

export function dayRainbow(now = Date.now()) {
  return DAY_RAINBOW[kstWeekday(now)];
}
