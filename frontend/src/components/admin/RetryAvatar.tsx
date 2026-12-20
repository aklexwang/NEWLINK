import { useEffect, useState } from 'react';

/**
 * 방 사진: 화면에 보일 때만 불러오고, 실패하면 잠시 뒤 다시 시도한다.
 * (목록에 수십 장이 한꺼번에 뜨면 일부가 실패해 깨진 그림으로 남던 문제, 12/20)
 */
export function RetryAvatar({ src, title, className }: { src: string; title?: string; className: string }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setAttempt(0);
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div className={`${className} flex items-center justify-center bg-muted text-sm font-bold text-muted-foreground`}>
        {(title ?? '').trim().slice(0, 1)}
      </div>
    );
  }
  const url = attempt === 0 ? src : `${src}${src.includes('?') ? '&' : '?'}retry=${attempt}`;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => {
        if (attempt >= 3) {
          setFailed(true);
          return;
        }
        // 1.5초 → 4초 → 8초 뒤 다시 (사진마다 조금씩 어긋나게)
        const wait = [1500, 4000, 8000][attempt] + Math.random() * 1000;
        window.setTimeout(() => setAttempt((n) => n + 1), wait);
      }}
    />
  );
}
