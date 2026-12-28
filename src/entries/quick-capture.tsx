import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { QuickCaptureApp } from '@/features/quick-capture/QuickCaptureApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QuickCaptureApp />
  </StrictMode>,
);
