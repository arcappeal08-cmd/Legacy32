import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { setPwaSwHooks } from './hooks/useOfflineState';
import './index.css';

if (typeof window !== 'undefined' && window.location.protocol !== 'file:') {
  const updateSW = registerSW({
    immediate: true,
    onOfflineReady() {
      setPwaSwHooks({ offlineReady: true, updateSW });
    },
    onNeedRefresh() {
      setPwaSwHooks({ needRefresh: true, updateSW });
    },
  });
  setPwaSwHooks({ updateSW });
} else {
  setPwaSwHooks({ offlineReady: true });
}

createRoot(document.getElementById('root')!).render(<App />);
