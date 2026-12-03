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
