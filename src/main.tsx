import { createRoot } from 'react-dom/client';
import '@fontsource/shippori-mincho-b1/500.css';
import '@fontsource/shippori-mincho-b1/800.css';
import '@fontsource/im-fell-double-pica/400.css';
import './style.css';
import { resume } from './online/session';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(<App />);
void resume();
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
