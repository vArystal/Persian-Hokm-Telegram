import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

/**
 * Phase 21: frontend-only accessibility settings (colorblind-safe mode,
 * left-handed mode). Persisted to localStorage following the auth.tsx key
 * pattern — deliberately NOT stored in the profile: no backend change.
 */
const SETTINGS_KEY = 'hokm.accessibility.settings';

export type AccessibilitySettings = {
  /** Colorblind-safe: suits render a shape + pattern badge, not just red/black. */
  colorblind: boolean;
  /** Left-handed: mirrors the hand-fan layout on the Table screen. */
  leftHanded: boolean;
};

const DEFAULTS: AccessibilitySettings = { colorblind: false, leftHanded: false };

const SettingsContext = createContext<AccessibilitySettings>(DEFAULTS);
const UpdateContext = createContext<(patch: Partial<AccessibilitySettings>) => void>(() => {});

function readStored(): AccessibilitySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) ?? {};
    return { colorblind: !!parsed.colorblind, leftHanded: !!parsed.leftHanded };
  } catch {
    return DEFAULTS;
  }
}

export function AccessibilitySettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AccessibilitySettings>(readStored);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // storage full/blocked — settings simply don't survive reload
    }
  }, [settings]);

  const update = useCallback((patch: Partial<AccessibilitySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const value = useMemo(() => settings, [settings]);

  return (
    <SettingsContext.Provider value={value}>
      <UpdateContext.Provider value={update}>{children}</UpdateContext.Provider>
    </SettingsContext.Provider>
  );
}

export const useAccessibilitySettings = () => useContext(SettingsContext);
export const useUpdateAccessibilitySettings = () => useContext(UpdateContext);

/**
 * Latin suit symbols for the colorblind-safe shape badge. Suits travel as the
 * Persian names everywhere in the API ('دل', 'خشت', 'پیک', 'گشنیز'); unknown
 * values fall back to the raw text so nothing ever renders empty.
 */
export const SUIT_SYMBOLS: Record<string, string> = {
  'دل': '♥',
  'خشت': '◆',
  'پیک': '♠',
  'گشنیز': '♣',
};
