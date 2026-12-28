import { AppPreferences } from '../types';

const PREFS_STORAGE_KEY = 'mech-drawing-pwa-prefs-v1';

function detectLikelyIpad(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return isIpad;
}

export function getDefaultPreferences(): AppPreferences {
  return {
    examDate: '2027-01-05',
    practiceRealism: 'exam-sim',
    pencilOnly: detectLikelyIpad(),
    paperStyle: 'white',
    gridStyle: 'grid5mm',
    baseLineWidth: 2.6,
    angleSnap: true,
    rulerAngleSnap: true,
    pointSnap: true,
    showCrosshair: true,
    waveColor: '#334155',
    eraserPixelRadius: 16,
    masteryMap: {},
    checkedCheatsheetIds: {},
  };
}

export function loadPreferences(): AppPreferences {
  const defaults = getDefaultPreferences();
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      ...defaults,
      ...parsed,
      masteryMap: { ...(parsed.masteryMap || {}) },
      checkedCheatsheetIds: { ...(parsed.checkedCheatsheetIds || {}) },
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors in private browsing
  }
}
