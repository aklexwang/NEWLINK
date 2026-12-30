/**
 * 초승달 (12/30 사장님 요청).
 * 텔레그램 스타(⭐)와 헷갈리지 않게 "별" 대신 쓰는 표시.
 * 이모지가 아니라 그림이라 폰·PC 어디서나 같은 모양으로 보인다.
 */
export function MoonIcon({
  size = 18,
  className = '',
  filled = true,
}: {
  size?: number;
  className?: string;
  /** false 면 선으로만 (하단 메뉴용) */
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden
      className={className}
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={filled ? 0 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20.5 15.2A8.6 8.6 0 0 1 9.3 3.9a8.6 8.6 0 1 0 11.2 11.3z" />
    </svg>
  );
}

/** 숫자까지 같이 (예: 🌙 12) */
export function MoonCount({
  value,
  size = 18,
  className = '',
}: {
  value: number;
  size?: number;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1 align-middle ${className}`}>
      <MoonIcon size={size} />
      {value}
    </span>
  );
}
