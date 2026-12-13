import { firstPostCreatedOn } from './created-on.logic';

describe('firstPostCreatedOn', () => {
  it('1번 글이 남아 있으면 그 날짜', () => {
    const html = `<div class="tgme_widget_message"><time datetime="2022-02-04T15:13:32+00:00">x</time></div>`;
    expect(firstPostCreatedOn(html)?.toISOString()).toBe(
      '2022-02-04T15:13:32.000Z',
    );
  });
  it('1번 글이 지워졌으면 모름', () => {
    expect(
      firstPostCreatedOn(
        '<div class="tgme_widget_message_error">Post not found</div>',
      ),
    ).toBeNull();
  });
});
