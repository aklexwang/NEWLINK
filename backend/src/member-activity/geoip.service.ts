import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'fs';
import { join } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { lookup as liteLookup } from 'geoip-lite';
import { Reader, type CityResponse } from 'maxmind';
import * as tar from 'tar';

export type IpGeo = {
  country: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  radiusKm: number | null;
  source: 'maxmind' | 'lite' | null;
};

const EMPTY: IpGeo = {
  country: null,
  city: null,
  lat: null,
  lng: null,
  radiusKm: null,
  source: null,
};

/**
 * IP → 대략 위치. MAXMIND_ACCOUNT_ID·MAXMIND_LICENSE_KEY 가 있으면 MaxMind GeoLite2-City(더 정밀),
 * 없거나 실패하면 geoip-lite(기본판). DB 는 서버가 켜질 때와 매주 내려받는다.
 */
@Injectable()
export class GeoIpService implements OnModuleInit {
  private readonly logger = new Logger(GeoIpService.name);
  private reader: Reader<CityResponse> | null = null;
  private loadedAt: Date | null = null;
  private lastError: string | null = null;
  private readonly dir = join(process.cwd(), 'uploads', 'geoip');

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    void this.refresh().catch(() => undefined);
  }

  private creds(): { id: string; key: string } | null {
    const id = (this.config.get<string>('MAXMIND_ACCOUNT_ID') ?? '').trim();
    const key = (this.config.get<string>('MAXMIND_LICENSE_KEY') ?? '').trim();
    return id && key ? { id, key } : null;
  }

  status() {
    return {
      configured: Boolean(this.creds()),
      loaded: Boolean(this.reader),
      loadedAt: this.loadedAt,
      lastError: this.lastError,
    };
  }

  /** 매주 월요일 새벽 4시 10분에 새 DB 받기 (MaxMind 는 주 2회 갱신) */
  @Cron('10 4 * * 1', { timeZone: 'Asia/Seoul' })
  async refresh(): Promise<void> {
    const creds = this.creds();
    if (!creds) return;
    try {
      mkdirSync(this.dir, { recursive: true });
      const tgz = join(this.dir, 'city.tar.gz');
      const url =
        'https://download.maxmind.com/geoip/databases/GeoLite2-City/download?suffix=tar.gz';
      const auth = Buffer.from(`${creds.id}:${creds.key}`).toString('base64');
      const res = await fetch(url, {
        headers: { Authorization: `Basic ${auth}` },
        redirect: 'follow',
      });
      if (!res.ok || !res.body) throw new Error(`download http ${res.status}`);
      await pipeline(
        Readable.fromWeb(res.body as never),
        createWriteStream(tgz),
      );
      const outDir = join(this.dir, 'x');
      rmSync(outDir, { recursive: true, force: true });
      mkdirSync(outDir, { recursive: true });
      await tar.x({ file: tgz, cwd: outDir });
      const mmdb = findMmdb(outDir);
      if (!mmdb) throw new Error('mmdb not found in archive');
      const target = join(this.dir, 'GeoLite2-City.mmdb');
      renameSync(mmdb, target);
      rmSync(outDir, { recursive: true, force: true });
      rmSync(tgz, { force: true });
      const { open } = await import('maxmind');
      this.reader = await open<CityResponse>(target);
      this.loadedAt = new Date();
      this.lastError = null;
      this.logger.log(
        `MaxMind GeoLite2-City 불러옴 (${Math.round(statSync(target).size / 1e6)}MB)`,
      );
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.logger.warn(`MaxMind DB 받기 실패: ${this.lastError}`);
      // 예전에 받아 둔 파일이 있으면 그거라도 쓴다
      const target = join(this.dir, 'GeoLite2-City.mmdb');
      if (!this.reader && existsSync(target)) {
        const { open } = await import('maxmind');
        this.reader = await open<CityResponse>(target).catch(() => null);
      }
    }
  }

  lookup(ip: string): IpGeo {
    if (!ip) return EMPTY;
    if (this.reader) {
      try {
        const r = this.reader.get(ip);
        if (r) {
          const city =
            r.city?.names?.en ?? r.subdivisions?.[0]?.names?.en ?? null;
          const sub = r.subdivisions?.[0]?.names?.en;
          return {
            country:
              r.country?.iso_code ?? r.registered_country?.iso_code ?? null,
            city: city && sub && city !== sub ? `${city}, ${sub}` : city,
            lat: r.location?.latitude ?? null,
            lng: r.location?.longitude ?? null,
            radiusKm: r.location?.accuracy_radius ?? null,
            source: 'maxmind',
          };
        }
      } catch {
        /* 잘못된 IP 등은 기본판으로 */
      }
    }
    const g = liteLookup(ip);
    if (!g) return EMPTY;
    const ll = g.ll;
    const hasLl = ll && !(ll[0] === 0 && ll[1] === 0);
    return {
      country: g.country ? g.country.slice(0, 2) : null,
      city: g.city || null,
      lat: hasLl ? ll[0] : null,
      lng: hasLl ? ll[1] : null,
      radiusKm: g.area ?? null,
      source: 'lite',
    };
  }
}

function findMmdb(dir: string): string | null {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      const found = findMmdb(p);
      if (found) return found;
    } else if (name.endsWith('.mmdb')) return p;
  }
  return null;
}
