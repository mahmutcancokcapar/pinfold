import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/shared/theme/tokens.css';
import { NoteWindowApp } from '@/features/note-window/NoteWindowApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NoteWindowApp />
  </StrictMode>,
);
