import { reportRumError } from '../utils/rum';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isChunkLoadError, reloadFresh } from '../utils/chunkReload';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Prevent full white-screen when a provider throws in Telegram WebView. */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportRumError(`Crash: ${error?.message ?? String(error)}`);
    console.error('[AppErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      // 새 버전이 배포돼서 예전 화면 조각이 사라진 경우: 영어 오류 대신 쉬운 안내 (12/16)
      const newVersion = isChunkLoadError(this.state.error);
      return (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-nl-bg px-6 text-center">
          <p className="text-lg font-bold text-nl-text">
            {newVersion ? '텔레링크가 새로워졌어요' : '화면을 불러오지 못했습니다'}
          </p>
          <p className="max-w-sm text-sm text-nl-muted">
            {newVersion
              ? '아래 버튼을 누르면 새 버전으로 바로 열려요.'
              : this.state.error.message || '알 수 없는 오류가 발생했습니다.'}
          </p>
          <button
            type="button"
            className="mt-2 rounded-xl bg-[var(--nl-day)] px-5 py-2.5 text-sm font-semibold text-white"
            onClick={() => reloadFresh()}
          >
            {newVersion ? '새로고침' : '다시 시도'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
