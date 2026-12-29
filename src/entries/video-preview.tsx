import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { VideoPreviewApp } from '@/features/recorder/VideoPreviewApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <VideoPreviewApp />
  </StrictMode>,
);
