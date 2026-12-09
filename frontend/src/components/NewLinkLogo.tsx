interface NewLinkLogoProps {
  compact?: boolean;
}

/** 회원 화면 로고: TeleLink 로고 이미지 (은색 글씨 + 하늘색 빛, 배경 투명) */
export function NewLinkLogo({ compact = false }: NewLinkLogoProps) {
  const height = compact ? 18 : 31;
  return (
    <img
      src={compact ? '/telelink-logo-sm.png' : '/telelink-logo.png'}
      srcSet={compact ? '/telelink-logo-sm.png 1x, /telelink-logo.png 2x' : '/telelink-logo.png 2x'}
      alt="TeleLink"
      draggable={false}
      className="inline-block select-none"
      style={{ height, width: 'auto' }}
    />
  );
}
