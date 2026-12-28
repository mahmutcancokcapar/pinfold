import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { HubApp } from '@/features/hub/HubApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HubApp />
  </StrictMode>,
);
