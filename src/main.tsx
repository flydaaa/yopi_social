import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { LiveCommunityProvider } from './live/LiveCommunityProvider';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <LiveCommunityProvider>
        <App />
      </LiveCommunityProvider>
    </BrowserRouter>
  </StrictMode>
);
