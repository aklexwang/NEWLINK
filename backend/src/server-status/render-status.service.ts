import { Injectable, Logger } from '@nestjs/common';

/**
 * Render 에 직접 물어보는 요금제·용량·전송량 (12/31).
 * RENDER_API_KEY 환경변수가 있어야 쓴다. 열쇠가 없으면 connected:false 만 돌려주고,
 * 어드민 화면이 "열쇠를 넣으면 보여요" 안내를 띄운다.
 * 읽기만 한다 — 아무것도 바꾸지 않는다.
 */
@Injectable()
export class RenderStatusService {
  private readonly logger = new Logger(RenderStatusService.name);
  private cache: { at: number; data: RenderSummary } | null = null;
  private readonly cacheMs = 5 * 60_000;

  private key() {
    return (process.env.RENDER_API_KEY ?? '').trim();
  }

  private async call<T>(path: string): Promise<T | null> {
    const key = this.key();
    if (!key) return null;
    try {
      const res = await fetch(`https://api.render.com/v1${path}`, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        this.logger.warn(`Render ${path} → ${res.status}`);
        return null;
      }
      return (await res.json()) as T;
    } catch (err) {
      this.logger.warn(`Render ${path} 실패: ${String(err).slice(0, 120)}`);
      return null;
    }
  }

  /** Render 목록 응답은 [{ service: {...} }] 또는 [{...}] 두 가지로 온다 */
  private unwrap(rows: unknown, keys: string[]): Record<string, unknown>[] {
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => {
      const r = (row ?? {}) as Record<string, unknown>;
      for (const k of keys) {
        const inner = r[k];
        if (inner && typeof inner === 'object') return inner as Record<string, unknown>;
      }
      return r;
    });
  }

  private num(v: unknown): number | null {
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  private str(v: unknown): string | null {
    return typeof v === 'string' && v ? v : null;
  }

  async summary(force = false): Promise<RenderSummary> {
    if (!this.key())
      return {
        connected: false,
        note: 'Render 열쇠(RENDER_API_KEY)가 없어서 요금제·전송량은 못 가져와요.',
        services: [],
        databases: [],
        bandwidth: null,
      };
    const now = Date.now();
    if (!force && this.cache && now - this.cache.at < this.cacheMs)
      return this.cache.data;

    const [svcRaw, pgRaw] = await Promise.all([
      this.call<unknown>('/services?limit=20'),
      this.call<unknown>('/postgres?limit=20'),
    ]);

    const services = this.unwrap(svcRaw, ['service']).map((s) => {
      const detail = (s.serviceDetails ?? {}) as Record<string, unknown>;
      return {
        id: this.str(s.id),
        name: this.str(s.name),
        type: this.str(s.type),
        plan: this.str(detail.plan) ?? this.str(s.plan),
        region: this.str(detail.region) ?? this.str(s.region),
        suspended: this.str(s.suspended),
      };
    });

    const databases = this.unwrap(pgRaw, ['postgres']).map((p) => ({
      id: this.str(p.id),
      name: this.str(p.name),
      plan: this.str(p.plan),
      status: this.str(p.status),
      version: this.str(p.version) ?? this.num(p.version)?.toString() ?? null,
      storageGb:
        this.num(p.diskSizeGB) ??
        this.num(p.storageGB) ??
        this.num(p.storageGb) ??
        null,
    }));

    const webId = services.find((s) => s.type === 'web_service')?.id ?? null;
    const bandwidth = webId ? await this.monthBandwidth(webId) : null;

    const data: RenderSummary = {
      connected: true,
      note: null,
      services,
      databases,
      bandwidth,
    };
    this.cache = { at: now, data };
    return data;
  }

  /** 이달 1일부터 지금까지 나간 전송량 (못 가져오면 null) */
  private async monthBandwidth(serviceId: string) {
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth(), 1);
    const range = `startTime=${encodeURIComponent(start.toISOString())}&endTime=${encodeURIComponent(end.toISOString())}`;
    // Render 가 자리값 이름을 바꾼 적이 있어 두 가지로 물어본다
    const tries = [
      `/metrics/bandwidth?resource=${serviceId}&${range}`,
      `/metrics/bandwidth?resourceId=${serviceId}&${range}`,
    ];
    for (const path of tries) {
      const raw = await this.call<unknown>(path);
      const total = sumMetricBytes(raw);
      if (total !== null)
        return {
          since: start.toISOString(),
          bytes: total,
          gb: Math.round((total / 1024 / 1024 / 1024) * 100) / 100,
        };
    }
    return null;
  }
}

export type RenderSummary = {
  connected: boolean;
  note: string | null;
  services: {
    id: string | null;
    name: string | null;
    type: string | null;
    plan: string | null;
    region: string | null;
    suspended: string | null;
  }[];
  databases: {
    id: string | null;
    name: string | null;
    plan: string | null;
    status: string | null;
    version: string | null;
    storageGb: number | null;
  }[];
  bandwidth: { since: string; bytes: number; gb: number } | null;
};

/**
 * Render 의 시계열 응답에서 값을 모두 더한다.
 * 모양이 여러 가지라 (values / points, value / v) 보이는 대로 긁는다.
 */
export function sumMetricBytes(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  let total = 0;
  let found = false;
  const walk = (node: unknown, depth: number) => {
    if (depth > 6 || !node) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    for (const key of ['value', 'v', 'bytes']) {
      const v = obj[key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        total += v;
        found = true;
      }
    }
    for (const key of ['values', 'points', 'data', 'series', 'metrics']) {
      if (obj[key]) walk(obj[key], depth + 1);
    }
  };
  walk(raw, 0);
  return found ? Math.round(total) : null;
}
