jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  Interval: () => () => undefined,
  ScheduleModule: { forRoot: () => ({ module: class ScheduleRootMock {} }) },
}));
import { PublicStatsService } from './public-stats.service';
import { LinkType } from '../channels/channel.entity';

type AnyRow = { channel: { id: string; linkType: LinkType; category: string; title: string; username: string | null }; lastPostAt: Date; activityKind: 'post' };

describe('home feed: one line per post (max 3 per room)', () => {
  const t = (m: number) => new Date(Date.UTC(2026, 11, 16, 0, m)).toISOString();
  const posts: Record<string, { messageId: number; text: string; mediaType: string; views: null; postedAt: string }[]> = {
    a: [
      { messageId: 30, text: 'a3', mediaType: 'video', views: null, postedAt: t(50) },
      { messageId: 20, text: 'a2', mediaType: 'video', views: null, postedAt: t(30) },
      { messageId: 10, text: 'a1', mediaType: 'video', views: null, postedAt: t(10) },
    ],
    b: [
      { messageId: 5, text: 'b2', mediaType: 'text', views: null, postedAt: t(40) },
      { messageId: 4, text: 'b1', mediaType: 'text', views: null, postedAt: t(20) },
    ],
  };
  const svc = Object.create(PublicStatsService.prototype) as {
    scanFeedRows: (rows: AnyRow[], cursor: string | undefined, limit: number, filter: null) => Promise<{ items: { channel: { id: string }; post?: { text: string } }[]; nextCursor: string | null }>;
    recentPostsFor: (ids: string[]) => Promise<Map<string, unknown[]>>;
  };
  svc.recentPostsFor = async (ids) => new Map(ids.map((id) => [id, posts[id] ?? []]));
  const ch = (id: string) => ({ id, linkType: LinkType.CHANNEL, category: '뉴스', title: id, username: id });
  const rows: AnyRow[] = [
    { channel: ch('a'), lastPostAt: new Date(t(50)), activityKind: 'post' },
    { channel: ch('b'), lastPostAt: new Date(t(40)), activityKind: 'post' },
  ];

  it('orders all posts by time and keeps older posts of the same room', async () => {
    const r = await svc.scanFeedRows(rows, undefined, 10, null);
    expect(r.items.map((x) => x.post?.text)).toEqual(['a3', 'b2', 'a2', 'b1', 'a1']);
  });

  it('paginates with the post-level cursor without repeats', async () => {
    const p1 = await svc.scanFeedRows(rows, undefined, 2, null);
    expect(p1.items.map((x) => x.post?.text)).toEqual(['a3', 'b2']);
    const p2 = await svc.scanFeedRows(rows, p1.nextCursor ?? undefined, 2, null);
    expect(p2.items.map((x) => x.post?.text)).toEqual(['a2', 'b1']);
    const p3 = await svc.scanFeedRows(rows, p2.nextCursor ?? undefined, 2, null);
    expect(p3.items.map((x) => x.post?.text)).toEqual(['a1']);
  });
});

describe('spacedFeedPosts (10분 안 여러 글은 최신 것만)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { spacedFeedPosts } = require('./public-stats.service') as typeof import('./public-stats.service');
  const at = (m: number) => ({ postedAt: new Date(Date.UTC(2026, 11, 16, 6, m)).toISOString(), m });
  it('keeps only the latest within 10 minutes, then max 3', () => {
    const list = [at(50), at(46), at(41), at(39), at(30), at(29), at(10), at(1)];
    expect(spacedFeedPosts(list).map((p) => p.m)).toEqual([50, 39, 29]);
  });
});
