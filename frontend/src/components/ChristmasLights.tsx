import { useEffect, useRef } from 'react';

/** 크리스마스 장식은 2026-12-25 (한국 시간) 밤까지만 */
const CHRISTMAS_END = Date.parse('2026-12-26T00:00:00+09:00');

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

/** 카테고리 줄: 검색창과 비슷하지만 다른 느낌 — 천천히 내리는 눈 + 따뜻한 빛 두세 개 */
export function ChristmasSnow() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    type Flake = { x: number; y: number; r: number; v: number; s: number };
    let flakes: Flake[] = [];
    let glows: { x: number; y: number; r: number; c: string; p: number }[] = [];

    const setup = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: 34 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + Math.random() * 1.6,
        v: 0.15 + Math.random() * 0.35,
        s: Math.random() * 6.28,
      }));
      glows = [
        { x: w * 0.18, y: h * 0.5, r: h * 0.9, c: '232,67,58', p: 0 },
        { x: w * 0.55, y: h * 0.3, r: h * 0.8, c: '247,201,72', p: 2 },
        { x: w * 0.85, y: h * 0.7, r: h * 0.9, c: '46,158,106', p: 4 },
      ];
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const g of glows) {
        const a = 0.1 + 0.06 * Math.sin(t / 1400 + g.p);
        const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
        grad.addColorStop(0, `rgba(${g.c},${a})`);
        grad.addColorStop(1, `rgba(${g.c},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      for (const f of flakes) {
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
