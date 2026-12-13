import {
  firstExternalUrl,
  isPrivateAddress,
  parseLinkPreviewHtml,
} from './link-preview.logic';

describe('글 속 기사 링크 카드', () => {
  it('글에서 첫 외부 링크만 (텔레그램 링크 제외)', () => {
    expect(
      firstExternalUrl(
        '[매일경제] 제목\n\nhttps://t.me/x https://www.mk.co.kr/news/economy/12233055.',
      ),
    ).toBe('https://www.mk.co.kr/news/economy/12233055');
    expect(firstExternalUrl('링크 없음')).toBeNull();
  });
  it('내부망 주소는 막는다', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.0.1',
      '172.20.0.1',
      '169.254.169.254',
      '::1',
      'fd00::1',
      '::ffff:10.0.0.1',
    ])
      expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
  });
  it('og:image·제목·사이트 이름을 읽는다 (상대 주소·http 도 https 로)', () => {
    const html = `<html><head><meta property="og:image" content="/img/a.jpg"><meta property="og:title" content="정부, 2045 국가전략 발표"><meta property="og:site_name" content="매일경제"></head></html>`;
    expect(parseLinkPreviewHtml(html, 'http://www.mk.co.kr/news/1')).toEqual({
      url: 'http://www.mk.co.kr/news/1',
      image: 'https://www.mk.co.kr/img/a.jpg',
      title: '정부, 2045 국가전략 발표',
      description: null,
      site: '매일경제',
    });
    expect(parseLinkPreviewHtml('<html></html>', 'https://x.com')).toBeNull();
  });
  it('대표 사진이 없으면 제목·요약만 있는 카드', () => {
    const html = `<html><head><title>3권분립은 : 클리앙</title><meta name="description" content="중학교 때  배운거"></head></html>`;
    expect(
      parseLinkPreviewHtml(html, 'https://www.clien.net/service/board/park/1'),
    ).toEqual({
      url: 'https://www.clien.net/service/board/park/1',
      image: '',
      title: '3권분립은 : 클리앙',
      description: '중학교 때 배운거',
      site: 'clien.net',
    });
  });
});
