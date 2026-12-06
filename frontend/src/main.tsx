import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { installChunkReloadListener } from './utils/chunkReload';
import { flushRum, installRumErrorHandlers } from './utils/rum';

installChunkReloadListener();
installRumErrorHandlers();
// 지난번에 못 보낸 속도 기록은 로그인 정보가 붙은 뒤(몇 초 뒤)에 보낸다
window.setTimeout(flushRum, 5000);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
