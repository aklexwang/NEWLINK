import { useEffect, useState } from 'react';
import { checkInStars, getMyStars, type StarMe } from '../api/stars';

/**
 * 달 상태 보관 (12/28).
 * 서버가 404 를 주면(= umbra 가 아닌 기존 주소) 계속 null 이라 화면 어디에도 달이 안 나온다.
 */
let current: StarMe | null = null;
let checkedIn = false;
const listeners = new Set<(v: StarMe | null) => void>();

function publish(next: StarMe | null) {
  current = next;
  for (const fn of listeners) fn(next);
}

export function setStars(next: StarMe | null) {
  if (next) publish(next);
}

/** 앱에 들어올 때 한 번: 오늘치 달 받기 */
export async function checkInOnce() {
  if (checkedIn) return current;
  checkedIn = true;
  const me = await checkInStars();
  publish(me);
  return me;
}

export async function refreshStars() {
  const me = await getMyStars();
  publish(me);
  return me;
}

/** 로그아웃·회원 바뀜 */
export function resetStars() {
  checkedIn = false;
  publish(null);
}

/** 달 기능을 시험 중인 주소인지 (umbra). 로그아웃 상태에서도 칸은 보여 준다 (12/30) */
export function isStarsTestHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return h.startsWith('umbra.') || h === 'localhost' || h === '127.0.0.1';
}

export function useStars(): StarMe | null {
  const [value, setValue] = useState<StarMe | null>(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => {
      listeners.delete(setValue);
    };
  }, []);
  return value;
}
