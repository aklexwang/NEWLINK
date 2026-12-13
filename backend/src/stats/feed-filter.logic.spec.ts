import {
  countAdHits,
  defaultFeedFilter,
  hasBlockWord,
  isAdPost,
  normalizeFeedFilter,
} from './feed-filter.logic';

describe('feed-filter.logic', () => {
  const s = defaultFeedFilter();
  it('광고 글: 광고 단어 2개 이상', () => {
    const royal =
      '♠️로얄홀덤 현재 1번방 만포진행중 대기 2명 VIP 5포 진행시 폭탄이벤트 하이 핸드 잭팟 이벤트 바인 문의 @royal24cs';
    expect(countAdHits(royal, s.adWords)).toBeGreaterThanOrEqual(3);
    expect(isAdPost(royal, s)).toBe(true);
    expect(
      isAdPost('카톡 안쓰는 전번 전부다 삽니다 15000원 전번당 @dasam1', s),
    ).toBe(true);
  });
  it('정보 글은 통과', () => {
    expect(
      isAdPost(
        '코스피 엊그제 말씀드린 MDD선에서 최악으로 가지는 않는 듯합니다. 이벤트 일정 정리',
        s,
      ),
    ).toBe(false);
    expect(isAdPost(null, s)).toBe(false);
  });
  it('설정 정리', () => {
    const n = normalizeFeedFilter({
      adWords: [' 바인 ', '바인', ''],
      minHits: 9,
    });
    expect(n.adWords).toEqual(['바인']);
    expect(n.minHits).toBe(2);
    expect(n.excludeCategories).toContain('홍보');
  });
});

describe('hasBlockWord (홈 피드 숨길 키워드)', () => {
  it('글이나 방 이름에 키워드가 있으면 숨긴다 (대소문자·띄어쓰기 무시)', () => {
    expect(hasBlockWord(['오늘 토 토 사이트 오픈'], ['토토'])).toBe(true);
    expect(hasBlockWord([null, 'Casino Room'], ['casino'])).toBe(true);
    expect(hasBlockWord(['평범한 뉴스'], ['토토'])).toBe(false);
  });
  it('키워드가 없으면 아무것도 숨기지 않는다', () => {
    expect(hasBlockWord(['토토'], [])).toBe(false);
  });
  it('저장할 때 빈 값·중복은 빠진다', () => {
    expect(
      normalizeFeedFilter({ blockWords: ['토토', ' ', '토토'] }).blockWords,
    ).toEqual(['토토']);
    expect(normalizeFeedFilter({}).blockWords).toEqual([]);
  });
});
