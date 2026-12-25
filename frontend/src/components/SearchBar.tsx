import { ChristmasBokeh, isChristmasSeason } from './ChristmasLights';
import { useEffect, useRef } from 'react';
import type { Channel } from '../types/channel';
import { linkTypeLabel } from '../utils/linkType';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  isLoading?: boolean;
  variant?: 'default' | 'google' | 'dashboard';
  className?: string;
  suggestions?: Channel[];
  suggestionsLoading?: boolean;
  /** 금지어에 걸린 검색어일 때 목록 대신 보여줄 안내 문구 */
  blockedMessage?: string | null;
  showSuggestions?: boolean;
  onSelectSuggestion?: (channel: Channel) => void;
  onCloseSuggestions?: () => void;
  placeholder?: string;
  linkType?: 'all' | 'channel' | 'group';
  onLinkTypeChange?: (value: 'all' | 'channel' | 'group') => void;
}

function SearchIcon({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
    </svg>
  );
}

export function SearchBar({
  value,
  onChange,
  onSearch,
  isLoading,
  variant = 'default',
  className = '',
  suggestions = [],
  suggestionsLoading = false,
  blockedMessage = null,
  showSuggestions = false,
  onSelectSuggestion,
  onCloseSuggestions,
  placeholder = '텔레그램 채널·그룹 검색',
}: SearchBarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const open =
    showSuggestions &&
    value.trim().length > 0 &&
    (suggestionsLoading || suggestions.length > 0 || Boolean(blockedMessage));

  useEffect(() => {
    if (!open || !onCloseSuggestions) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        onCloseSuggestions();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, onCloseSuggestions]);

  /** 제안 목록이 화면(하단 메뉴 위)까지만 내려오고 안에서 스크롤되게 높이를 맞춘다 */
  const fitToViewport = (el: HTMLUListElement | null) => {
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      const nav = document.querySelector('nav[data-bottom-nav]');
      const bottom = nav ? nav.getBoundingClientRect().top : window.innerHeight;
      el.style.maxHeight = `${Math.max(180, bottom - top - 8)}px`;
    };
    requestAnimationFrame(fit);
  };

  const suggestionPanel = open ? (
    <ul
      role="listbox"
      aria-label="검색 제안"
      ref={fitToViewport}
      style={{ maxHeight: 'calc(100dvh - 260px)' }}
      className={`absolute left-0 right-0 z-20 overflow-y-auto overscroll-contain border border-t-0 border-nl-line bg-nl-card shadow-[0_4px_12px_rgba(32,33,36,0.18)] ${
        variant === 'google' ? 'rounded-b-3xl' : 'rounded-b-2xl'
      }`}
    >
      {blockedMessage ? (
        <li className="px-4 py-3 text-sm font-semibold text-red-500">🚫 {blockedMessage}</li>
      ) : suggestionsLoading && suggestions.length === 0 ? (
        <li className="px-4 py-3 text-sm text-nl-muted">검색 중…</li>
      ) : (
        suggestions.map((channel) => {
          const subtitle =
            (channel.description ?? '').trim() ||
            `${linkTypeLabel(channel.linkType)} · ${channel.category}`;
          return (
            <li key={channel.id}>
              <button
                type="button"
                role="option"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSelectSuggestion?.(channel)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-nl-elev"
              >
                <SearchIcon className="h-[18px] w-[18px] shrink-0 fill-[#9aa0a6]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-nl-text">{channel.title}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-nl-muted">{subtitle}</span>
                </span>
              </button>
            </li>
          );
        })
      )}
    </ul>
  ) : null;

  if (variant === 'dashboard') {
    const xmas = isChristmasSeason();
    return (
      <div id="search-section" ref={rootRef} className={`relative w-full ${className}`}>
        {/* 일식비행 검색창: 뒤에 구름빛(코로나)이 번지는 검은 알약 */}
        {!xmas && (
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 -z-10 -translate-x-1/2 -translate-y-1/2"
            style={{
              width: '128%',
              height: 132,
              background:
                'radial-gradient(ellipse at center, rgba(228,239,255,0.50), rgba(210,228,250,0.22) 42%, rgba(180,206,240,0.07) 62%, transparent 76%)',
              filter: 'blur(6px)',
            }}
          />
        )}
        <div
          className={`rounded-[28px] ${xmas ? 'xmas-ring p-[2px]' : ''} ${open ? 'rounded-b-none' : ''}`}
        >
        <div
          className={`relative flex h-[53px] items-stretch overflow-hidden rounded-[28px] bg-black ${
            open ? 'rounded-b-none' : ''
          }`}
        >
          {xmas && <ChristmasBokeh />}
          {/* 돋보기를 눌러도 검색 ([검색] 버튼은 없앰: 키보드 검색/엔터 또는 돋보기) */}
          <button
            type="button"
            aria-label="검색"
            onClick={onSearch}
            className="relative flex shrink-0 items-center pl-5 pr-0.5"
          >
            <SearchIcon className="h-[22px] w-[22px] fill-[#f1f5fa]" />
          </button>
          <input
            id="search-input"
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSearch();
              if (e.key === 'Escape') onCloseSuggestions?.();
            }}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            placeholder={placeholder}
            className="relative min-w-0 flex-1 bg-transparent px-2.5 text-[16px] font-semibold text-nl-text outline-none placeholder:font-medium placeholder:text-[#b4bcc8]"
          />
          {isLoading && <span className="relative flex items-center px-3 text-xs text-nl-muted">...</span>}
        </div>
        </div>
        {open ? (
          <ul
            role="listbox"
            aria-label="검색 제안"
            ref={fitToViewport}
            style={{ maxHeight: 'calc(100dvh - 260px)' }}
            className="absolute left-0 right-0 z-20 overflow-y-auto overscroll-contain rounded-b-2xl border border-t-0 border-nl-line bg-nl-card shadow-lg"
          >
            {blockedMessage ? (
              <li className="px-4 py-3 text-sm font-semibold text-red-500">🚫 {blockedMessage}</li>
            ) : suggestionsLoading && suggestions.length === 0 ? (
              <li className="px-4 py-3 text-sm text-nl-muted">검색 중…</li>
            ) : (
              suggestions.map((channel) => {
                const subtitle =
                  (channel.description ?? '').trim() ||
                  `${linkTypeLabel(channel.linkType)} · ${channel.category}`;
                return (
                  <li key={channel.id}>
                    <button
                      type="button"
                      role="option"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onSelectSuggestion?.(channel)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-nl-elev"
                    >
                      <SearchIcon className="h-[18px] w-[18px] shrink-0 fill-[#9aa3b5]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] text-nl-text">{channel.title}</span>
                        <span className="mt-0.5 block truncate text-[12px] text-nl-muted">{subtitle}</span>
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        ) : null}
      </div>
    );
  }

  if (variant === 'google') {
    return (
      <div id="search-section" ref={rootRef} className={`relative w-full max-w-[520px] ${className}`}>
        <div
          className={`flex h-[46px] items-center gap-1 border border-nl-line bg-nl-card px-3 transition-shadow ${
            open
              ? 'rounded-t-3xl border-b-transparent shadow-[0_1px_6px_rgba(32,33,36,0.16)]'
              : 'rounded-full shadow-[0_1px_6px_rgba(32,33,36,0.16)] hover:shadow-[0_1px_8px_rgba(32,33,36,0.24)] focus-within:border-transparent focus-within:shadow-[0_1px_8px_rgba(32,33,36,0.28)]'
          }`}
        >
          <input
            id="search-input"
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSearch();
              if (e.key === 'Escape') onCloseSuggestions?.();
            }}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent px-1 text-[16px] text-nl-text outline-none placeholder:text-nl-muted"
          />
          {value && !isLoading && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                onCloseSuggestions?.();
              }}
              aria-label="검색어 지우기"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-nl-muted hover:bg-nl-elev"
            >
              ✕
            </button>
          )}
          {isLoading ? (
            <span className="shrink-0 px-2 text-xs text-tg-hint">...</span>
          ) : (
            <button
              type="button"
              onClick={onSearch}
              aria-label="검색 시작"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-nl-elev"
            >
              <SearchIcon className="h-5 w-5 fill-[#4285f4]" />
            </button>
          )}
        </div>
        {suggestionPanel}
      </div>
    );
  }

  return (
    <div id="search-section" ref={rootRef} className={`relative px-4 pb-2 pt-1 ${className}`}>
      <div
        className={`flex items-center gap-1 border border-black/[0.06] bg-nl-card px-2 py-2 shadow-sm ${
          open ? 'rounded-t-2xl border-b-transparent' : 'rounded-2xl'
        }`}
      >
        <input
          id="search-input"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSearch();
            if (e.key === 'Escape') onCloseSuggestions?.();
          }}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent px-1 text-[15px] text-tg-text outline-none placeholder:text-tg-hint"
        />
        {value && !isLoading && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              onCloseSuggestions?.();
            }}
            aria-label="검색어 지우기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-tg-hint hover:bg-black/[0.04]"
          >
            ✕
          </button>
        )}
        {isLoading ? (
          <span className="shrink-0 px-2 text-xs text-tg-hint">...</span>
        ) : (
          <button
            type="button"
            onClick={onSearch}
            aria-label="검색 시작"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-black/[0.04]"
          >
            <SearchIcon className="h-5 w-5 fill-tg-link" />
          </button>
        )}
      </div>
      {suggestionPanel}
    </div>
  );
}
