import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { ScreenshotOverlayApp } from '@/features/screenshot/ScreenshotOverlayApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ScreenshotOverlayApp />
  </StrictMode>,
);
