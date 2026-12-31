interface NewLinkLogoProps {
  compact?: boolean;
}

/** 회원 화면 로고: 일식비행 손그림 TeleLink 마크 (Link 의 L·i 동그라미만 하늘색) */
export function NewLinkLogo({ compact = false }: NewLinkLogoProps) {
  const height = compact ? 21 : 36;
  return (
    <svg
      viewBox="0 0 306 74"
      role="img"
      aria-label="TeleLink"
      className="inline-block select-none"
      style={{
        height,
        width: 'auto',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 5.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        overflow: 'visible',
      }}
    >
      <path d="M6 12H42M24 12V58M46 41H78A16.4 16.4 0 1 0 73.4 53.4M94 6V58M109 41H141A16.4 16.4 0 1 0 136.4 53.4M230 58V25M230 40A14 14 0 0 1 258 40V58M276 6V58M300 25L277 44M285 38L301 58M204 26V47" />
      <g style={{ stroke: '#9cc4ee' }}>
        <path d="M160 12V58H193" />
        <circle cx="204" cy="58" r="11" />
      </g>
      <circle cx="204" cy="13" r="3.6" style={{ fill: 'currentColor', stroke: 'none' }} />
    </svg>
  );
}
