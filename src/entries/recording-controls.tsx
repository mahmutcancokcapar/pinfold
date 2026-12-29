import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { RecordingControlsApp } from '@/features/recorder/RecordingControlsApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RecordingControlsApp />
  </StrictMode>,
);
