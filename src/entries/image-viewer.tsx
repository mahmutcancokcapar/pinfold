import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { ImageViewerApp } from '@/features/image-viewer/ImageViewerApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ImageViewerApp />
  </StrictMode>,
);
