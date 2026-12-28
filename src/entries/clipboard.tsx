import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { ClipboardApp } from '@/features/clipboard/ClipboardApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ClipboardApp />
  </StrictMode>,
);
