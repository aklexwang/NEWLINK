import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChannelPost } from './channel-post.entity';
import { PostPreviewCache } from './post-preview-cache.entity';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { extractTelegramUsernameFromLink } from '../channels/telegram-username';
import { parsePostEmbedHtml, type PostEmbedPreview } from './post-embed.logic';
import { createPreviewTelegramFetcher } from './public-telegram-fetch.logic';
import { firstExternalUrl } from './link-preview.logic';
import { LinkPreviewService } from './link-preview.service';
import { privateRoomKey, ProtectedPostService } from './protected-post.service';
import { SavedPhotosService } from './saved-photos.service';

const CACHE_MS = 3 * 60 * 60 * 1000;
/** 텔레그램이 잠깐 막을 때(429)는 예전에 받아 둔 것을 대신 보여 준다 */
const STALE_MS = 24 * 60 * 60 * 1000;
const EMPTY_CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 3000;

/**
 * 홈 피드 게시글을 텔레그램 상자(iframe) 대신 직접 그리기 위한 정보.
 * 아이폰은 iframe 이 터치를 가로채 아무 데나 눌러도 방으로 넘어가서, 글·사진만 받아 우리 화면에 그린다.
 * 우리 서버에는 저장하지 않고(메모리 30분), 우리 목록에 있는 공개 채널 글만 가져온다.
 */
@Injectable()
export class PostPreviewService {
  private readonly logger = new Logger(PostPreviewService.name);
  private readonly cache = new Map<
    string,
    { at: number; data: PostEmbedPreview | null }
  >();
  private readonly inflight = new Map<
    string,
    Promise<PostEmbedPreview | null>
  >();
  private readonly fetcher = createPreviewTelegramFetcher();

  constructor(
    @InjectRepository(Channel)
    private readonly channelRepository: Repository<Channel>,
    @InjectRepository(PostPreviewCache)
    private readonly stored: Repository<PostPreviewCache>,
    @InjectRepository(ChannelPost)
    private readonly posts: Repository<ChannelPost>,
    private readonly links: LinkPreviewService,
    private readonly protectedPosts: ProtectedPostService,
    private readonly saved: SavedPhotosService,
  ) {}

  /** "사진 저장"을 켠 방인지 (1분 기억) */
  private readonly saveOn = new Map<string, { on: boolean; at: number }>();
  private async savesPhotos(channelId: string): Promise<boolean> {
    const hit = this.saveOn.get(channelId);
    if (hit && Date.now() - hit.at < 60_000) return hit.on;
    const row = await this.channelRepository
      .findOne({ where: { id: channelId }, select: ['id', 'savePhotos'] })
      .catch(() => null);
    const on = Boolean(row?.savePhotos);
    this.saveOn.set(channelId, { on, at: Date.now() });
    return on;
  }

  /**
   * 글 미리보기. "사진 저장"을 켠 방(12/17)은 사진을 우리 DB 에 작게 저장해 우리 주소로 주고,
   * 텔레그램에서 방이 없어져 글을 못 읽으면 저장해 둔 글·사진으로 보여 준다 (영상은 저장 안 함).
   */
  async get(
    channelId: string,
    messageId: number,
  ): Promise<PostEmbedPreview | null> {
    let data: PostEmbedPreview | null = null;
    let failure: unknown = null;
    try {
      data = await this.getLive(channelId, messageId);
    } catch (error) {
      failure = error;
    }
    if (!(await this.savesPhotos(channelId).catch(() => false))) {
      if (failure) throw failure;
      return data;
    }
    if (data && data.images.length > 0) {
      const mine = await this.saved
        .ensure(channelId, messageId, data.images)
        .catch(() => null);
      return mine ? { ...data, images: mine } : data;
    }
    if (data && (data.text || data.videoUrl || data.linkPreview)) return data;
    // 텔레그램에서 못 읽음(방이 없어짐 등): 저장해 둔 것으로
    const fallback = await this.fromSaved(channelId, messageId);
    if (fallback) return fallback;
    if (failure) throw failure;
    return data;
  }

  private async fromSaved(
    channelId: string,
    messageId: number,
  ): Promise<PostEmbedPreview | null> {
    const images = await this.saved.list(channelId, messageId);
    const channel = await this.channelRepository
      .findOne({ where: { id: channelId }, select: ['id', 'username', 'link'] })
      .catch(() => null);
    const username = (
      channel?.username?.replace(/^@/, '') ??
      extractTelegramUsernameFromLink(channel?.link ?? '') ??
      privateRoomKey(channelId)
    ).toLowerCase();
    const old = await this.stored
      .findOne({ where: { key: `${username}/${messageId}` } })
      .catch(() => null);
    let base: PostEmbedPreview | null = null;
    if (old) {
      try {
        base = JSON.parse(old.data) as PostEmbedPreview;
      } catch {
        base = null;
      }
    }
    if (!base) {
      const post = await this.posts
        .findOne({ where: { channelId, messageId } })
        .catch(() => null);
      if (!post)
        return images.length
          ? {
              text: '',
              images,
              hasVideo: false,
              videoUrl: null,
              views: null,
              postedAt: null,
            }
          : null;
      base = {
        text: post.textExcerpt ?? post.searchText ?? '',
        images: [],
        hasVideo: post.mediaType === 'video',
        videoUrl: null,
        views: post.views ?? null,
        postedAt: post.postedAt ? new Date(post.postedAt).toISOString() : null,
      };
    }
    if (!base.text && images.length === 0) return null;
    // 저장한 사진만 (텔레그램 주소는 이미 죽었을 수 있음). 영상은 저장 안 하므로 주소 비움
    return { ...base, images, videoUrl: null };
  }

  private async getLive(
    channelId: string,
    messageId: number,
  ): Promise<PostEmbedPreview | null> {
    if (!Number.isInteger(messageId) || messageId <= 0 || messageId > 1e9) {
      throw new NotFoundException('게시글을 찾을 수 없어요.');
    }
    const channel = await this.channelRepository.findOne({
      where: { id: channelId, status: ChannelStatus.ACTIVE },
      select: ['id', 'username', 'link'],
    });
    const username = (
      channel?.username?.replace(/^@/, '') ??
      extractTelegramUsernameFromLink(channel?.link ?? '') ??
      ''
    ).trim();
    if (!channel) throw new NotFoundException('게시글을 찾을 수 없어요.');
    if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(username)) {
      // 비공개(초대 링크) 방: 공개 웹이 없어서, 어드민이 허용한 방만 회원 계정으로 읽는다
      const pkey = privateRoomKey(channel.id);
      if (!(await this.protectedPosts.allowed(pkey)))
        throw new NotFoundException('게시글을 찾을 수 없어요.');
      const prot = await this.protectedPosts.get(channel, pkey, messageId);
      return prot
        ? {
            text: prot.text,
            images: prot.images,
            hasVideo: false,
            videoUrl: null,
            views: null,
            postedAt: null,
          }
        : null;
    }
    const key = `${username.toLowerCase()}/${messageId}`;
    let hit = this.cache.get(key);
    // 서버가 다시 켜져 메모리가 비었으면 DB 에 보관한 것부터
    if (!hit) {
      const row = await this.stored
        .findOne({ where: { key } })
        .catch(() => null);
      if (row && Date.now() - row.fetchedAt.getTime() < STALE_MS) {
        try {
          hit = {
            at: row.fetchedAt.getTime(),
            data: JSON.parse(row.data) as PostEmbedPreview,
          };
          this.cache.set(key, hit);
        } catch {
          hit = undefined;
        }
      }
    }
    const ttl = hit?.data ? CACHE_MS : EMPTY_CACHE_MS;
    if (hit && Date.now() - hit.at < ttl)
      return this.withLinkCard(key, hit.data);

    let job = this.inflight.get(key);
    if (!job) {
      job = this.load(username, messageId, channel)
        .then(({ data, cacheable }) => {
          if (cacheable) {
            this.remember(key, data);
            return data;
          }
          const old = hit;
          if (old?.data && Date.now() - old.at < STALE_MS) return old.data;
          return data;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, job);
    }
    return job.then((data) => this.withLinkCard(key, data));
  }

  /**
   * 링크만 있는 글인데 기사 카드가 비어 있으면(처음에 기사 사이트가 늦었던 경우) 다시 붙인다.
   * 기사 미리보기는 따로 기억해 두므로 가볍다. 붙으면 보관본도 새로 저장.
   */
  private async withLinkCard(
    key: string,
    data: PostEmbedPreview | null,
  ): Promise<PostEmbedPreview | null> {
    if (!data || data.images.length > 0 || data.videoUrl || data.linkPreview)
      return data;
    const url = firstExternalUrl(data.text);
    if (!url) return data;
    const card = await this.links.get(url).catch(() => null);
    if (!card) return data;
    const next = { ...data, linkPreview: card };
    this.remember(key, next);
    return next;
  }

  /** 429·타임아웃 같은 일시 실패는 기억하지 않고, 다음 요청에서 다시 시도한다 */
  private async load(
    username: string,
    messageId: number,
    channel?: Channel,
  ): Promise<{ data: PostEmbedPreview | null; cacheable: boolean }> {
    // 어드민이 허용한 콘텐츠 보호 방: 공개 웹(t.me)은 어차피 "앱에서 보세요"라서 바로 회원 계정으로
    if (channel && (await this.protectedPosts.allowed(username))) {
      const prot = await this.protectedPosts.get(channel, username, messageId);
      if (prot)
        return {
          data: {
            text: prot.text,
            images: prot.images,
            hasVideo: false,
            videoUrl: null,
            views: null,
            postedAt: null,
          },
          cacheable: true,
        };
    }
    const res = await this.fetcher.fetchHtml(
      `https://t.me/${encodeURIComponent(username)}/${messageId}?embed=1`,
    );
    if (!res.html) return { data: null, cacheable: false };
    if (res.status >= 400) {
      return { data: null, cacheable: res.status < 429 };
    }
    const data = parsePostEmbedHtml(res.html);
    // 콘텐츠 보호 채널("앱에서 보세요"): 어드민이 허용한 방만 회원 계정으로 읽는다
    if (
      channel &&
      res.html.includes('message_media_not_supported') &&
      (data == null || data.images.length === 0)
    ) {
      const prot = await this.protectedPosts.get(channel, username, messageId);
      if (prot) {
        return {
          data: {
            text: prot.text || data?.text || '',
            images: prot.images,
            hasVideo: false,
            videoUrl: null,
            views: data?.views ?? null,
            postedAt: data?.postedAt ?? null,
          },
          cacheable: true,
        };
      }
    }
    // 사진·영상이 없는 글: 글 속 기사 링크의 대표 사진을 카드로 (텔레그램 앱처럼)
    if (data && data.images.length === 0 && !data.videoUrl) {
      const url = firstExternalUrl(data.text);
      if (url) data.linkPreview = await this.links.get(url);
    }
    return { data, cacheable: true };
  }

  /** 관리자 진단: 글 하나가 왜 카드 없이 나오는지 */
  async diagnose(username: string, messageId: number) {
    const res = await this.fetcher.fetchHtml(
      `https://t.me/${encodeURIComponent(username)}/${messageId}?embed=1`,
    );
    const data = res.html ? parsePostEmbedHtml(res.html) : null;
    const url = data ? firstExternalUrl(data.text) : null;
    return {
      embedStatus: res.status,
      parsed: !!data,
      images: data?.images.length ?? 0,
      videoUrl: data?.videoUrl ?? null,
      text: data?.text?.slice(0, 300) ?? null,
      firstUrl: url,
      link: url ? await this.links.diagnose(url) : null,
    };
  }

  private remember(key: string, data: PostEmbedPreview | null) {
    if (this.cache.size >= CACHE_MAX) {
      for (const oldest of this.cache.keys()) {
        this.cache.delete(oldest);
        break;
      }
    }
    this.cache.set(key, { at: Date.now(), data });
    // 받은 글은 DB 에도 보관 (보호 방 사진은 서버 임시 파일이라 제외 — 회원 계정으로 다시 읽음)
    if (
      data &&
      !data.images.some((src) => src.startsWith('/api/media/feed-protected/'))
    ) {
      void this.stored
        .save({ key, data: JSON.stringify(data), fetchedAt: new Date() })
        .catch(() => undefined);
    }
  }

  /**
   * 미리 받아 두기: 홈 피드에 고른 방의 최근 글 중 아직 없는 것을 조금씩 받아 둔다.
   * 회원이 피드를 열 때 텔레그램에 한꺼번에 몰리지 않게 (피드는 중요 — 12/13 사장님).
   */
  private warming = false;

  @Cron('*/5 * * * *')
  async warmFeed(): Promise<void> {
    if (this.warming || process.env.NODE_ENV === 'test') return;
    this.warming = true;
    try {
      const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      const rows: Array<{
        channelId: string;
        messageId: number;
        username: string | null;
      }> = await this.posts.query(
        `SELECT p.channel_id AS "channelId", p.message_id AS "messageId", c.username AS "username"
           FROM channel_posts p
           JOIN channels c ON c.id = p.channel_id
          WHERE c.feed_picked = true AND c.status = $1
            AND p.posted_at > $2 AND p.deleted_at IS NULL
          ORDER BY p.posted_at DESC
          LIMIT 60`,
        [ChannelStatus.ACTIVE, since],
      );
      let fetched = 0;
      for (const r of rows) {
        if (fetched >= 15) break;
        const u =
          (r.username ?? '').replace(/^@/, '').toLowerCase() ||
          privateRoomKey(r.channelId);
        const key = `${u}/${Number(r.messageId)}`;
        const hit = this.cache.get(key);
        if (hit?.data && Date.now() - hit.at < CACHE_MS) continue;
        await this.get(r.channelId, Number(r.messageId)).catch(() => null);
        fetched += 1;
        await new Promise((res) => setTimeout(res, 3000));
      }
    } catch (error) {
      this.logger.warn(`피드 미리 받기 실패: ${String(error)}`);
    } finally {
      this.warming = false;
    }
  }
}
