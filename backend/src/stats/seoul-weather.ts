/**
 * 서울 현재 날씨 (카테고리 줄 장식용). Open-Meteo 무료 API, 키 없음.
 * 서버에서 15분마다 한 번만 받아 모든 회원이 같이 쓴다. 실패하면 마지막 값(없으면 null).
 */
export type SeoulWeatherKind =
  | 'clear'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'thunder';

export type SeoulWeather = {
  kind: SeoulWeatherKind;
  isDay: boolean;
  tempC: number | null;
  code: number;
  at: string;
};

const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=weather_code,is_day,temperature_2m&timezone=Asia%2FSeoul';
const TTL_MS = 15 * 60 * 1000;

let cache: { at: number; value: SeoulWeather | null } | null = null;
let inflight: Promise<SeoulWeather | null> | null = null;

export function weatherKindFromCode(code: number): SeoulWeatherKind {
  if (code >= 95) return 'thunder';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code === 2 || code === 3) return 'cloudy';
  return 'clear';
}

export async function getSeoulWeather(): Promise<SeoulWeather | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(URL, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        current?: {
          weather_code?: number;
          is_day?: number;
          temperature_2m?: number;
        };
      };
      const code = Number(json.current?.weather_code);
      if (!Number.isFinite(code)) throw new Error('no code');
      const value: SeoulWeather = {
        kind: weatherKindFromCode(code),
        isDay: json.current?.is_day !== 0,
        tempC: Number.isFinite(Number(json.current?.temperature_2m))
          ? Number(json.current?.temperature_2m)
          : null,
        code,
        at: new Date().toISOString(),
      };
      cache = { at: Date.now(), value };
      return value;
    } catch {
      // 실패: 5분 뒤 다시 시도, 그동안은 마지막 값
      const last = cache?.value ?? null;
      cache = { at: Date.now() - TTL_MS + 5 * 60 * 1000, value: last };
      return last;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
