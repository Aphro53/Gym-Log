import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { ErrorScreen } from './app/ErrorScreen.tsx';
import { startRouter } from './app/router.ts';
import { requestProtectedStorage } from './pwa/storage.ts';
import { registerServiceWorker } from './pwa/updates.ts';
import './styles.css';

startRouter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
  </StrictMode>,
);

void registerServiceWorker();
void requestProtectedStorage();
