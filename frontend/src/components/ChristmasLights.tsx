import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../api/client';

/**
 * 장식(검색창 불빛·카테고리 날씨 효과)은 사장님이 끄라고 할 때까지 계속 켜 둔다 (2026-12-08 지시).
 * 끌 때는 아래 값을 원하는 날짜로 바꾸면 된다. 예) Date.parse('2027-01-01T00:00:00+09:00')
 */
const CHRISTMAS_END = Number.POSITIVE_INFINITY;

export function isChristmasSeason(now = Date.now()): boolean {
  return now < CHRISTMAS_END;
}

const COLORS = ['#e8433a', '#f2a33a', '#f7c948', '#2e9e6a', '#3aa6c9', '#ffffff'];

/** 검색창 안을 은은하게 채우는 크리스마스 불빛 방울 + 반짝이 (글자 뒤, 클릭 통과) */
export function ChristmasBokeh() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    type Dot = { x: number; y: number; r: number; c: string; a: number; p: number; v: number; dx: number };
    let dots: Dot[] = [];
    let sparks: { x: number; y: number; s: number }[] = [];

    const setup = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dots = Array.from({ length: 22 }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 5 + Math.random() * 16,
        c: COLORS[i % COLORS.length],
        a: 0.1 + Math.random() * 0.18,
        p: Math.random() * Math.PI * 2,
        v: 0.004 + Math.random() * 0.006,
        dx: (Math.random() - 0.5) * 0.12,
      }));
      sparks = Array.from({ length: 26 }, () => ({ x: Math.random() * w, y: Math.random() * h, s: Math.random() * 6.28 }));
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        if (!reduce) {
          d.p += d.v;
          d.x += d.dx;
          if (d.x < -30) d.x = w + 30;
          if (d.x > w + 30) d.x = -30;
        }
        ctx.globalAlpha = d.a * (0.6 + 0.4 * Math.sin(d.p * 3));
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (const s of sparks) {
        const a = (Math.sin(t / 380 + s.s) + 1) / 2;
        ctx.fillStyle = `rgba(255,255,255,${a * 0.8})`;
        ctx.fillRect(s.x, s.y, 1.3, 1.3);
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };

    setup();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(() => setup());
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}

/** 서울 현재 날씨 (서버가 15분마다 받아 둔 값). 앱 안에서 한 번만 불러 같이 쓴다 */
export type SeoulWeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'thunder';
type SeoulWeather = { kind: SeoulWeatherKind; isDay: boolean } | null;

let weatherCache: { at: number; value: SeoulWeather } | null = null;
let weatherInflight: Promise<SeoulWeather> | null = null;
const weatherListeners = new Set<(w: SeoulWeather) => void>();

function loadSeoulWeather(): Promise<SeoulWeather> {
  if (weatherCache && Date.now() - weatherCache.at < 10 * 60 * 1000) return Promise.resolve(weatherCache.value);
  if (weatherInflight) return weatherInflight;
  weatherInflight = apiClient
    .get<{ weather: SeoulWeather }>('/stats/weather')
    .then((r) => r.data?.weather ?? null)
    .catch(() => weatherCache?.value ?? null)
    .then((value) => {
      weatherCache = { at: Date.now(), value };
      weatherInflight = null;
      weatherListeners.forEach((fn) => fn(value));
      return value;
    });
  return weatherInflight;
}

export function useSeoulWeather(): SeoulWeather {
  const [w, setW] = useState<SeoulWeather>(weatherCache?.value ?? null);
  useEffect(() => {
    weatherListeners.add(setW);
    void loadSeoulWeather().then(setW);
    // 열어 둔 채로 있어도 15분마다 다시 확인
    const id = window.setInterval(() => void loadSeoulWeather(), 15 * 60 * 1000);
    return () => {
      weatherListeners.delete(setW);
      window.clearInterval(id);
    };
  }, []);
  return w;
}

/**
 * 카테고리 줄 장식: 서울 날씨를 따라간다.
 * 눈 → 눈송이 / 비 → 빗줄기 / 천둥 → 비 + 가끔 번쩍 / 맑은 낮 → 따뜻한 햇살 + 금빛 반짝이
 * 맑은 밤 → 반짝이는 별 + 달빛 / 흐림 → 천천히 흐르는 구름 / 안개 → 옅은 안개 띠
 */
export function ChristmasSnow() {
  const weather = useSeoulWeather();
  return <WeatherCanvas kind={weather?.kind ?? null} isDay={weather?.isDay ?? true} />;
}

function WeatherCanvas({ kind, isDay }: { kind: SeoulWeatherKind | null; isDay: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    type P = { x: number; y: number; r: number; v: number; s: number };
    let parts: P[] = [];
    let glows: { x: number; y: number; r: number; c: string; p: number; base: number }[] = [];
    let flash = 0;
    let nextFlashAt = performance.now() + 3000 + Math.random() * 5000;

    const setup = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rnd = (n: number, f: () => P) => Array.from({ length: n }, f);
      if (kind === 'snow') {
        parts = rnd(34, () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.7 + Math.random() * 1.6, v: 0.15 + Math.random() * 0.35, s: Math.random() * 6.28 }));
        glows = [
          { x: w * 0.18, y: h * 0.5, r: h * 0.9, c: '232,67,58', p: 0, base: 0.1 },
          { x: w * 0.55, y: h * 0.3, r: h * 0.8, c: '247,201,72', p: 2, base: 0.1 },
          { x: w * 0.85, y: h * 0.7, r: h * 0.9, c: '46,158,106', p: 4, base: 0.1 },
        ];
      } else if (kind === 'rain' || kind === 'thunder') {
        parts = rnd(kind === 'thunder' ? 46 : 38, () => ({ x: Math.random() * (w + 40), y: Math.random() * h, r: 7 + Math.random() * 8, v: 3.2 + Math.random() * 2.8, s: 0.25 + Math.random() * 0.35 }));
        glows = [
          { x: w * 0.25, y: h * 0.4, r: h * 1.1, c: '90,130,190', p: 0, base: 0.1 },
          { x: w * 0.75, y: h * 0.6, r: h * 1.1, c: '120,140,170', p: 3, base: 0.08 },
        ];
      } else if (kind === 'clear' && isDay) {
        parts = rnd(18, () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 1.4, v: 0.08 + Math.random() * 0.15, s: Math.random() * 6.28 }));
        glows = [
          { x: w * 0.82, y: h * 0.15, r: h * 1.6, c: '255,196,80', p: 0, base: 0.2 },
          { x: w * 0.3, y: h * 0.8, r: h * 1.1, c: '255,140,60', p: 2, base: 0.07 },
        ];
      } else if (kind === 'clear') {
        parts = rnd(30, () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.5 + Math.random() * 1.1, v: 0, s: Math.random() * 6.28 }));
        glows = [{ x: w * 0.86, y: h * 0.2, r: h * 1.0, c: '200,215,255', p: 0, base: 0.14 }];
      } else if (kind === 'cloudy' || kind === 'fog') {
        parts = rnd(kind === 'fog' ? 5 : 6, () => ({ x: Math.random() * w, y: (0.15 + Math.random() * 0.7) * h, r: h * (0.6 + Math.random() * 0.6), v: 0.08 + Math.random() * 0.12, s: Math.random() * 6.28 }));
        glows = isDay ? [{ x: w * 0.8, y: h * 0.2, r: h * 1.2, c: '255,220,150', p: 0, base: 0.05 }] : [];
      } else {
        parts = [];
        glows = [
          { x: w * 0.2, y: h * 0.5, r: h * 0.9, c: '232,67,58', p: 0, base: 0.08 },
          { x: w * 0.8, y: h * 0.5, r: h * 0.9, c: '46,158,106', p: 3, base: 0.08 },
        ];
      }
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const g of glows) {
        const a = g.base + g.base * 0.5 * Math.sin(t / 1400 + g.p);
        const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
        grad.addColorStop(0, `rgba(${g.c},${a})`);
        grad.addColorStop(1, `rgba(${g.c},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      if (kind === 'snow') {
        for (const f of parts) {
          if (!reduce) {
            f.y += f.v;
            f.x += Math.sin(t / 900 + f.s) * 0.2;
            if (f.y > h + 3) {
              f.y = -3;
              f.x = Math.random() * w;
            }
          }
          ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t / 500 + f.s) ** 2})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'rain' || kind === 'thunder') {
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.1;
        for (const d of parts) {
          if (!reduce) {
            d.y += d.v;
            d.x -= d.v * 0.25;
            if (d.y > h + d.r) {
              d.y = -d.r;
              d.x = Math.random() * (w + 40);
            }
          }
          ctx.strokeStyle = `rgba(180,205,255,${d.s})`;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.r * 0.25, d.y - d.r);
          ctx.stroke();
        }
        if (kind === 'thunder' && !reduce) {
          if (t > nextFlashAt) {
            flash = 1;
            nextFlashAt = t + 5000 + Math.random() * 7000;
          }
          if (flash > 0.01) {
            ctx.fillStyle = `rgba(220,230,255,${flash * 0.35})`;
            ctx.fillRect(0, 0, w, h);
            flash *= 0.86;
          }
        }
      } else if (kind === 'clear' && isDay) {
        for (const m of parts) {
          if (!reduce) {
            m.y -= m.v;
            m.x += Math.sin(t / 1200 + m.s) * 0.15;
            if (m.y < -3) {
              m.y = h + 3;
              m.x = Math.random() * w;
            }
          }
          ctx.fillStyle = `rgba(255,214,120,${0.25 + 0.45 * Math.sin(t / 600 + m.s) ** 2})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'clear') {
        for (const s of parts) {
          const a = (Math.sin(t / 700 + s.s) + 1) / 2;
          ctx.fillStyle = `rgba(255,255,255,${0.15 + a * 0.75})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'cloudy' || kind === 'fog') {
        for (const c of parts) {
          if (!reduce) {
            c.x += c.v;
            if (c.x - c.r > w) c.x = -c.r;
          }
          const a = kind === 'fog' ? 0.1 : 0.12;
          const grad =
            kind === 'fog'
              ? ctx.createLinearGradient(0, c.y - c.r * 0.3, 0, c.y + c.r * 0.3)
              : ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
          grad.addColorStop(0, `rgba(200,205,215,${kind === 'fog' ? 0 : a})`);
          grad.addColorStop(kind === 'fog' ? 0.5 : 1, `rgba(200,205,215,${kind === 'fog' ? a : 0})`);
          if (kind === 'fog') grad.addColorStop(1, 'rgba(200,205,215,0)');
          ctx.fillStyle = grad;
          if (kind === 'fog') ctx.fillRect(0, c.y - c.r * 0.3, w, c.r * 0.6);
          else {
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };

    setup();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(() => setup());
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [kind, isDay]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
