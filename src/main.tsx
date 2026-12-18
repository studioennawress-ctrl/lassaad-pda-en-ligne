import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initOfflinePWA } from './utils/pwaOffline';

// Register Service Worker and request persistent offline storage immediately
initOfflinePWA();

createRoot(document.getElementById('root')!).render(<App />);
