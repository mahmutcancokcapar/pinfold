import { useEffect, useState } from 'react';

import { pinfoldApi } from '@/shared/api/pinfold';
import { applyThemeMode } from '@/shared/theme/palette';
import type { AppSettings, ThemeMode } from '@/shared/types/note';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultColor: 'butter',
  restoreOpenNotes: true,
  autoCheckUpdates: true,
  hubLayout: 'grid',
  quickCaptureShortcut: 'Alt+Shift+N',
  screenshotShortcut: 'F3',
  clipboardShortcut: 'Alt+V',
  hubShortcut: 'Alt+Shift+H',
  gatherShortcut: 'Alt+Shift+G',
  launchOnStartup: true,
  minimizeToTray: true,
  hasPin: false,
  autoLockMinutes: 5,
  defaultOpacity: 1.0,
  reminderSoundEnabled: true,
};

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    let active = true;

    pinfoldApi
      .getSettings()
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded);
        applyThemeMode(loaded.theme);
      })
      .catch(() => {
        applyThemeMode('system');
      });

    const unlistenPromise = pinfoldApi.onSettingsChanged((updated) => {
      if (!active) return;
      setSettings(updated);
      applyThemeMode(updated.theme);
    });

    return () => {
      active = false;
      void unlistenPromise.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (settings.theme === 'system') {
        applyThemeMode('system');
      }
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [settings.theme]);

  const updateTheme = async (theme: ThemeMode) => {
    applyThemeMode(theme);
    const updated = await pinfoldApi.updateSettings({ theme });
    setSettings(updated);
  };

  return { settings, setSettings, updateTheme };
}
