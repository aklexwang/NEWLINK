import { firstPostCreatedOn } from './created-on.logic';

describe('firstPostCreatedOn', () => {
  it('첫 글(번호 1~3)이 남아 있으면 그 날짜', () => {
    const html = `<div data-post="news_kor/1"><a><time datetime="2022-02-04T15:13:32+00:00">x</time></a></div>`;
    expect(firstPostCreatedOn(html)?.toISOString()).toBe(
      '2022-02-04T15:13:32.000Z',
    );
  });
  it('첫 글이 지워졌으면(번호가 큼) 모름', () => {
    const html = `<div data-post="dada_news/98514721"><time datetime="2026-11-13T01:26:04+00:00"></time></div>`;
    expect(firstPostCreatedOn(html)).toBeNull();
  });
});
