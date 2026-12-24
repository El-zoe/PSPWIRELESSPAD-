import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  sanitizeSettings,
  saveSettings,
} from '../engine/settings';
import type { ControllerSettings } from '../engine/types';

export function useSettings() {
  const [settings, setSettings] = useState<ControllerSettings>(() => loadSettings());

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const updateSetting = useCallback(
    <K extends keyof ControllerSettings>(key: K, value: ControllerSettings[K]) => {
      setSettings((prev) => sanitizeSettings({ ...prev, [key]: value }));
    },
    []
  );

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS });
  }, []);

  return {
    settings,
    updateSetting,
    resetSettings,
  };
}
