import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { RecordingOverlayApp } from '@/features/recorder/RecordingOverlayApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RecordingOverlayApp />
  </StrictMode>,
);
