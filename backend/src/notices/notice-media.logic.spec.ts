import {
  parseNoticeMedia,
  sniffNoticeMime,
  NOTICE_MEDIA_MAX,
} from './notice-media.logic';

const id = '123e4567-e89b-12d3-a456-426614174000';

describe('공지 사진·영상', () => {
  it('파일 앞부분으로 종류를 알아낸다', () => {
    const pad = Buffer.alloc(12);
    expect(
      sniffNoticeMime(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), pad])),
    ).toBe('image/jpeg');
    expect(
      sniffNoticeMime(
        Buffer.concat([
          Buffer.from([0, 0, 0, 0x20]),
          Buffer.from('ftypisom'),
          pad,
        ]),
      ),
    ).toBe('video/mp4');
    expect(
      sniffNoticeMime(Buffer.concat([Buffer.from('<svg>'), pad])),
    ).toBeNull();
  });
  it('우리 이미지 주소만, 최대 10개 받는다', () => {
    const list = parseNoticeMedia([
      { url: `/api/images/${id}`, type: 'video' },
      { url: 'https://evil.com/x.png', type: 'image' },
      { url: `/api/images/../x`, type: 'image' },
    ]);
    expect(list).toEqual([{ url: `/api/images/${id}`, type: 'video' }]);
    const many = Array.from({ length: 15 }, () => ({
      url: `/api/images/${id}`,
      type: 'image',
    }));
    expect(parseNoticeMedia(JSON.stringify(many))).toHaveLength(
      NOTICE_MEDIA_MAX,
    );
    expect(parseNoticeMedia('not json')).toEqual([]);
  });
});
