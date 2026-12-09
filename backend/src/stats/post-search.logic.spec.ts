import { likePattern, makeSnippet, postQueryLength } from './post-search.logic';

describe('post search helpers', () => {
  it('escapes LIKE wildcards with a single backslash', () => {
    expect(likePattern('홍길동')).toBe('%홍길동%');
    expect(likePattern('50%_a')).toBe('%50\\%\\_a%');
    expect(likePattern('a\\b')).toBe('%a\\\\b%');
  });
  it('counts characters without spaces', () => {
    expect(postQueryLength('홍 길')).toBe(2);
    expect(postQueryLength('홍길동')).toBe(3);
  });
  it('cuts a snippet around the match', () => {
    const text = 'x'.repeat(100) + '홍길동' + 'y'.repeat(200);
    const s = makeSnippet(text, '홍길동');
    expect(s.startsWith('…')).toBe(true);
    expect(s).toContain('홍길동');
    expect(s.length).toBeLessThan(200);
  });
});
