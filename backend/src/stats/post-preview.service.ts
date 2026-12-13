import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Channel, ChannelStatus } from '../channels/channel.entity';
import { extractTelegramUsernameFromLink } from '../channels/telegram-username';
import { parsePostEmbedHtml, type PostEmbedPreview } from './post-embed.logic';
import { createPreviewTelegramFetcher } from './public-telegram-fetch.logic';
import { firstExternalUrl } from './link-preview.logic';
import { LinkPreviewService } from './link-preview.service';
import { ProtectedPostService } from './protected-post.service';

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
    private readonly links: LinkPreviewService,
    private readonly protectedPosts: ProtectedPostService,
  ) {}

  async get(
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
    if (!channel || !/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(username)) {
      throw new NotFoundException('게시글을 찾을 수 없어요.');
    }
    const key = `${username.toLowerCase()}/${messageId}`;
    const hit = this.cache.get(key);
    const ttl = hit?.data ? CACHE_MS : EMPTY_CACHE_MS;
    if (hit && Date.now() - hit.at < ttl) return hit.data;

    let job = this.inflight.get(key);
    if (!job) {
      job = this.load(username, messageId, channel)
        .then(({ data, cacheable }) => {
          if (cacheable) {
            this.remember(key, data);
            return data;
          }
          if (hit?.data && Date.now() - hit.at < STALE_MS) return hit.data;
          return data;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, job);
    }
    return job;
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
  }
}
