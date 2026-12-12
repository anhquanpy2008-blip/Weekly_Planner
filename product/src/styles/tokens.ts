import type { Theme, ThemeTokens } from '../domain/types.js';

export const PRESET_THEMES: Theme[] = [
  {
    id: 'sage',
    name: 'Xanh lá',
    mode: 'light',
    builtin: true,
    tokens: {
      background: '#F7F6F2',
      surface: '#FFFFFF',
      surfaceMuted: '#EFECE6',
      sidebar: '#F1EFE9',
      text: '#1C2420',
      muted: '#5D6862',
      border: '#E4E0D8',
      primary: '#2F6049',
      onPrimary: '#FFFFFF',
      focus: '#2F6049',
      danger: '#B83B3F',
      warning: '#9A6316',
      success: '#2F6049',
      categoryWork: '#D7E7DC',
      categoryStudy: '#E5DFF0',
      categoryHealth: '#F2E5C6',
      categoryPersonal: '#D8E7F3',
      categoryRest: '#EFE0DA',
      categoryOther: '#EAE8E2',
      categoryText: '#1F2A24',
    },
  },
  {
    id: 'ocean',
    name: 'Xanh dương',
    mode: 'light',
    builtin: true,
    tokens: {
      background: '#F5F7FA',
      surface: '#FFFFFF',
      surfaceMuted: '#ECEFF4',
      sidebar: '#EFF2F6',
      text: '#16202C',
      muted: '#556270',
      border: '#DFE4EC',
      primary: '#275985',
      onPrimary: '#FFFFFF',
      focus: '#275985',
      danger: '#B83B3F',
      warning: '#9A6316',
      success: '#2F6049',
      categoryWork: '#D7E7DC',
      categoryStudy: '#E5DFF0',
      categoryHealth: '#F2E5C6',
      categoryPersonal: '#D8E7F3',
      categoryRest: '#EFE0DA',
      categoryOther: '#EAE8E2',
      categoryText: '#1C2630',
    },
  },
  {
    id: 'lavender',
    name: 'Tím nhạt',
    mode: 'light',
    builtin: true,
    tokens: {
      background: '#F8F7FA',
      surface: '#FFFFFF',
      surfaceMuted: '#F0EDF4',
      sidebar: '#F2F0F6',
      text: '#231D2C',
      muted: '#625970',
      border: '#E5E0EC',
      primary: '#5D4A85',
      onPrimary: '#FFFFFF',
      focus: '#5D4A85',
      danger: '#B83B3F',
      warning: '#9A6316',
      success: '#2F6049',
      categoryWork: '#D7E7DC',
      categoryStudy: '#E5DFF0',
      categoryHealth: '#F2E5C6',
      categoryPersonal: '#D8E7F3',
      categoryRest: '#EFE0DA',
      categoryOther: '#EAE8E2',
      categoryText: '#231D2C',
    },
  },
  {
    id: 'coffee',
    name: 'Kem ấm',
    mode: 'light',
    builtin: true,
    tokens: {
      background: '#F7F4EE',
      surface: '#FDFBF7',
      surfaceMuted: '#EFE9DF',
      sidebar: '#F2ECE3',
      text: '#261E18',
      muted: '#6A5D52',
      border: '#E4DBD0',
      primary: '#735036',
      onPrimary: '#FFFFFF',
      focus: '#735036',
      danger: '#B83B3F',
      warning: '#9A6316',
      success: '#2F6049',
      categoryWork: '#D7E7DC',
      categoryStudy: '#E5DFF0',
      categoryHealth: '#F2E5C6',
      categoryPersonal: '#D8E7F3',
      categoryRest: '#EFE0DA',
      categoryOther: '#EAE8E2',
      categoryText: '#261E18',
    },
  },
  {
    id: 'midnight',
    name: 'Đêm tối',
    mode: 'dark',
    builtin: true,
    tokens: {
      background: '#121417',
      surface: '#191C21',
      surfaceMuted: '#22262D',
      sidebar: '#0E1013',
      text: '#ECEEF2',
      muted: '#9BA3B0',
      border: '#2C313A',
      primary: '#7CA8DB',
      onPrimary: '#101824',
      focus: '#7CA8DB',
      danger: '#E88B8E',
      warning: '#E5BC73',
      success: '#7BC49A',
      categoryWork: '#294235',
      categoryStudy: '#3A334D',
      categoryHealth: '#4B3E24',
      categoryPersonal: '#283C52',
      categoryRest: '#4D3833',
      categoryOther: '#31363B',
      categoryText: '#EDF1EE',
    },
  },
  {
    id: 'forest',
    name: 'Xanh tối',
    mode: 'dark',
    builtin: true,
    tokens: {
      background: '#131614',
      surface: '#1A1E1B',
      surfaceMuted: '#232925',
      sidebar: '#0F1210',
      text: '#EBEFE9',
      muted: '#9AA69D',
      border: '#2C332E',
      primary: '#84B896',
      onPrimary: '#11241A',
      focus: '#84B896',
      danger: '#E88B8E',
      warning: '#E5BC73',
      success: '#84B896',
      categoryWork: '#294235',
      categoryStudy: '#3A334D',
      categoryHealth: '#4B3E24',
      categoryPersonal: '#283C52',
      categoryRest: '#4D3833',
      categoryOther: '#31363B',
      categoryText: '#EDF1EE',
    },
  },
  {
    id: 'sample-mist-hills',
    name: 'Đồi xanh',
    mode: 'light',
    builtin: true,
    tokens: {
      background: '#F3F6F2',
      surface: '#FFFFFF',
      surfaceMuted: '#EAF0E9',
      sidebar: '#EEF3ED',
      text: '#19261F',
      muted: '#53665C',
      border: '#D9E4DB',
      primary: '#2B644A',
      onPrimary: '#FFFFFF',
      focus: '#2B644A',
      danger: '#B83B3F',
      warning: '#9A6316',
      success: '#2B644A',
      categoryWork: '#D7E7DC',
      categoryStudy: '#E5DFF0',
      categoryHealth: '#F2E5C6',
      categoryPersonal: '#D8E7F3',
      categoryRest: '#EFE0DA',
      categoryOther: '#EAE8E2',
      categoryText: '#19261F',
    },
    background: {
      kind: 'image',
      source: '/themes/mist-hills.svg',
      mimeType: 'image/svg+xml',
      fileName: 'mist-hills.svg',
      isAnimated: false,
      alt: 'Minh họa vector đồi núi trong sương sớm tông xanh lá dịu mắt',
      overlayOpacity: 0.48,
      blurPx: 0,
      surfaceOpacity: 0.9,
      position: 'bottom',
    },
  },
  {
    id: 'sample-aurora-night',
    name: 'Ánh đêm',
    mode: 'dark',
    builtin: true,
    tokens: {
      background: '#0D131A',
      surface: '#141C26',
      surfaceMuted: '#1C2633',
      sidebar: '#0B1016',
      text: '#EDF3F8',
      muted: '#99AAB8',
      border: '#263445',
      primary: '#73C2A8',
      onPrimary: '#0B1E18',
      focus: '#73C2A8',
      danger: '#E88B8E',
      warning: '#E5BC73',
      success: '#73C2A8',
      categoryWork: '#224238',
      categoryStudy: '#333052',
      categoryHealth: '#493D22',
      categoryPersonal: '#213B54',
      categoryRest: '#4A3431',
      categoryOther: '#2B343D',
      categoryText: '#EDF3F8',
    },
    background: {
      kind: 'preset',
      source: 'aurora-night',
      mimeType: 'image/svg+xml',
      isAnimated: true,
      alt: 'Hiệu ứng cực quang đêm chuyển động cực chậm tông xanh ngọc và lam đậm',
      overlayOpacity: 0.42,
      blurPx: 0,
      surfaceOpacity: 0.86,
      position: 'center',
    },
  },
  {
    id: 'sample-zen-ripples',
    name: 'Sóng nhẹ',
    mode: 'light',
    builtin: true,
    tokens: {
      background: '#F6F3EC',
      surface: '#FFFDF9',
      surfaceMuted: '#EFE9DE',
      sidebar: '#F2ECE1',
      text: '#241E18',
      muted: '#64594E',
      border: '#E2D8C8',
      primary: '#6D4F37',
      onPrimary: '#FFFFFF',
      focus: '#6D4F37',
      danger: '#B83B3F',
      warning: '#9A6316',
      success: '#2F6049',
      categoryWork: '#D7E7DC',
      categoryStudy: '#E5DFF0',
      categoryHealth: '#F2E5C6',
      categoryPersonal: '#D8E7F3',
      categoryRest: '#EFE0DA',
      categoryOther: '#EAE8E2',
      categoryText: '#241E18',
    },
    background: {
      kind: 'preset',
      source: 'zen-ripples',
      mimeType: 'image/svg+xml',
      isAnimated: true,
      alt: 'Hiệu ứng vòng sóng thiền và ánh sáng ấm lan tỏa nhẹ nhàng',
      overlayOpacity: 0.45,
      blurPx: 0,
      surfaceOpacity: 0.9,
      position: 'center',
    },
  },
];

export function isBuiltinTheme(theme: Pick<Theme, 'id' | 'builtin'>): boolean {
  return Boolean(theme.builtin) || PRESET_THEMES.some((p) => p.id === theme.id);
}

export const ALLOWED_TOKEN_KEYS: (keyof ThemeTokens)[] = [
  'background',
  'surface',
  'surfaceMuted',
  'sidebar',
  'text',
  'muted',
  'border',
  'primary',
  'onPrimary',
  'focus',
  'danger',
  'warning',
  'success',
  'categoryWork',
  'categoryStudy',
  'categoryHealth',
  'categoryPersonal',
  'categoryRest',
  'categoryOther',
  'categoryText',
];

const TOKEN_CSS_VAR_MAP: Record<keyof ThemeTokens, string> = {
  background: '--wf-bg',
  surface: '--wf-surface',
  surfaceMuted: '--wf-surface-muted',
  sidebar: '--wf-sidebar',
  text: '--wf-text',
  muted: '--wf-muted',
  border: '--wf-border',
  primary: '--wf-primary',
  onPrimary: '--wf-on-primary',
  focus: '--wf-focus',
  danger: '--wf-danger',
  warning: '--wf-warning',
  success: '--wf-success',
  categoryWork: '--wf-cat-work',
  categoryStudy: '--wf-cat-study',
  categoryHealth: '--wf-cat-health',
  categoryPersonal: '--wf-cat-personal',
  categoryRest: '--wf-cat-rest',
  categoryOther: '--wf-cat-other',
  categoryText: '--wf-cat-text',
};

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex);
}

export const isValidHex = isValidHexColor;

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  if (!isValidHexColor(hex)) return null;
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(rgb.r) + 0.7152 * toLin(rgb.g) + 0.0722 * toLin(rgb.b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface ContrastCheckResult {
  valid: boolean;
  passes: boolean;
  textOnBg: number;
  textOnSurface: number;
  onPrimaryOnPrimary: number;
  mutedOnSurface: number;
  issues: string[];
}

export function evaluateThemeContrast(tokens: ThemeTokens): ContrastCheckResult {
  const textOnBg = contrastRatio(tokens.text, tokens.background);
  const textOnSurface = contrastRatio(tokens.text, tokens.surface);
  const onPrimaryOnPrimary = contrastRatio(tokens.onPrimary, tokens.primary);
  const mutedOnSurface = contrastRatio(tokens.muted, tokens.surface);
  const issues: string[] = [];

  if (textOnBg < 4.5) {
    issues.push('Chữ trên nền hơi khó đọc');
  }
  if (textOnSurface < 4.5) {
    issues.push('Chữ trên thẻ hơi khó đọc');
  }
  if (onPrimaryOnPrimary < 4.5) {
    issues.push('Chữ trên nút chính hơi khó đọc');
  }
  if (mutedOnSurface < 3.0) {
    issues.push('Chữ phụ hơi mờ');
  }

  return {
    valid: issues.length === 0,
    passes: issues.length === 0,
    textOnBg,
    textOnSurface,
    onPrimaryOnPrimary,
    mutedOnSurface,
    issues,
  };
}

export function pickAccessibleOnColor(bgHex: string): string {
  const whiteContrast = contrastRatio('#FFFFFF', bgHex);
  const darkContrast = contrastRatio('#17263A', bgHex);
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#17263A';
}

export const pickReadableOnColor = pickAccessibleOnColor;

export function resolveActiveTheme(
  themes: Theme[],
  mode: 'light' | 'dark' | 'system',
  lightThemeId: string,
  darkThemeId: string,
  systemPrefersDark: boolean,
): Theme {
  const effectiveDark = mode === 'dark' || (mode === 'system' && systemPrefersDark);
  const targetId = effectiveDark ? darkThemeId : lightThemeId;
  return (
    themes.find((t) => t.id === targetId) ??
    themes.find((t) => t.mode === (effectiveDark ? 'dark' : 'light')) ??
    PRESET_THEMES[0]
  );
}

export function validateThemeImportJson(
  rawText: string,
): { ok: true; theme: Theme } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Tệp JSON theme không hợp lệ.' };
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: 'Cấu trúc theme không hợp lệ.' };
  }
  const obj = parsed as Record<string, unknown>;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Theme nhập khẩu';
  const mode: 'light' | 'dark' = obj.mode === 'dark' ? 'dark' : 'light';
  const rawTokens = obj.tokens as Record<string, unknown> | undefined;
  if (!rawTokens || typeof rawTokens !== 'object') {
    return { ok: false, error: 'Thiếu trường tokens trong tệp theme.' };
  }
  const base = (mode === 'dark' ? PRESET_THEMES[5] : PRESET_THEMES[0]).tokens;
  const merged: ThemeTokens = { ...base };
  for (const key of ALLOWED_TOKEN_KEYS) {
    if (key in rawTokens) {
      const val = rawTokens[key];
      if (typeof val !== 'string' || !isValidHexColor(val)) {
        return { ok: false, error: `Mã màu không hợp lệ ở "${key}": ${String(val)}` };
      }
      merged[key] = val;
    }
  }
  const check = evaluateThemeContrast(merged);
  if (!check.valid) {
    return { ok: false, error: `Theme không đạt chuẩn tương phản: ${check.issues[0]}` };
  }
  return {
    ok: true,
    theme: {
      id: `imported_${Date.now().toString(36)}`,
      name,
      mode,
      builtin: false,
      tokens: merged,
    },
  };
}

export function applyThemeToDocument(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.themeMode = theme.mode;
  root.dataset.themeId = theme.id;
  const hasBg = Boolean(theme.background && theme.background.kind !== 'none' && theme.background.source);
  root.dataset.hasBg = hasBg ? 'true' : 'false';
  const surfaceAlpha = hasBg
    ? Math.round(Math.min(1, Math.max(0.7, theme.background?.surfaceOpacity ?? 0.9)) * 100)
    : 100;
  const sidebarAlpha = hasBg ? Math.min(98, surfaceAlpha + 4) : 100;
  root.style.setProperty('--wf-surface-alpha', `${surfaceAlpha}%`);
  root.style.setProperty('--wf-sidebar-alpha', `${sidebarAlpha}%`);
  for (const key of ALLOWED_TOKEN_KEYS) {
    const cssVar = TOKEN_CSS_VAR_MAP[key];
    const value = theme.tokens[key];
    if (isValidHexColor(value)) {
      root.style.setProperty(cssVar, value);
    }
  }
}

export function getCategoryCssColor(kind: string): string {
  switch (kind) {
    case 'work':
      return 'var(--wf-cat-work)';
    case 'study':
      return 'var(--wf-cat-study)';
    case 'health':
      return 'var(--wf-cat-health)';
    case 'personal':
      return 'var(--wf-cat-personal)';
    case 'rest':
      return 'var(--wf-cat-rest)';
    default:
      return 'var(--wf-cat-other)';
  }
}

export const getCategoryCssVar = getCategoryCssColor;
