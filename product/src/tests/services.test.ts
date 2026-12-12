import { describe, expect, it } from 'vitest';
import {
  formatLunarFullVi,
  formatLunarHeaderLabel,
  lunarToSolar,
  solarToLunar,
} from '@/services/lunarProvider';
import { formatWeekRangeVi } from '@/domain/dateUtils';
import { fetchVietnamHolidays } from '@/api/holidaysApi';
import {
  evaluateThemeContrast,
  isValidHexColor,
  PRESET_THEMES,
} from '@/styles/tokens';
import { exportBackupJson, validateBackupJson } from '@/store/persistence';
import { createDemoSeedData } from '@/store/seed';

describe('Vietnamese Lunar Calendar (UTC+7)', () => {
  it('converts known Tet dates accurately', () => {
    const tet2026 = solarToLunar('2026-02-17');
    expect(tet2026.day).toBe(1);
    expect(tet2026.month).toBe(1);
    expect(tet2026.year).toBe(2026);
    expect(tet2026.isLeap).toBe(false);

    const tet2027 = solarToLunar('2027-02-06');
    expect(tet2027.day).toBe(1);
    expect(tet2027.month).toBe(1);
    expect(tet2027.year).toBe(2027);
    expect(tet2027.isLeap).toBe(false);

    expect(lunarToSolar(1, 1, 2026, false)).toBe('2026-02-17');
    expect(lunarToSolar(1, 1, 2027, false)).toBe('2027-02-06');
  });

  it('handles Vietnamese leap months accurately (2025 leap month 6 & 2023 leap month 2)', () => {
    const leap2025 = solarToLunar('2025-07-25');
    expect(leap2025.day).toBe(1);
    expect(leap2025.month).toBe(6);
    expect(leap2025.year).toBe(2025);
    expect(leap2025.isLeap).toBe(true);

    const leap2023 = solarToLunar('2023-03-22');
    expect(leap2023.day).toBe(1);
    expect(leap2023.month).toBe(2);
    expect(leap2023.year).toBe(2023);
    expect(leap2023.isLeap).toBe(true);
  });

  it('formats lunar header label with AL suffix, full tooltip, and cross-year week ranges', () => {
    expect(formatLunarHeaderLabel('2026-02-17')).toBe('01/01 AL');
    expect(formatLunarHeaderLabel('2025-07-25')).toBe('01/06N AL');
    expect(formatLunarFullVi('2026-02-17')).toContain('01/01/2026 Âm lịch');
    expect(formatWeekRangeVi('2026-12-28')).toBe('28/12/2026 – 03/01/2027');
  });
});

describe('Public Holiday Provider & Fallback', () => {
  it('returns labeled offline fallback when external API fails with 404 or network error', async () => {
    const fakeFailFetch = async () => new Response('Not Found', { status: 404 });
    const result = await fetchVietnamHolidays(2026, fakeFailFetch);
    expect(result.status).toBe('fallback');
    expect(result.provider).toContain('Offline');
    expect(result.holidays.some((h) => h.date === '2026-02-17')).toBe(true);
    expect(result.holidays.some((h) => h.date === '2026-09-02')).toBe(true);
  });

  it('parses valid Dorabot API payload and merges with lunar observances', async () => {
    const mockPayload = {
      thanh_cong: true,
      nam: 2026,
      ky_nghi: [
        {
          ma: 'tet_duong',
          ten: 'Tết Dương lịch',
          ngay_le: ['2026-01-01'],
          nghi_bu: [],
          hoan_doi: [],
          du_kien: false,
        },
      ],
    };
    const fakeOkFetch = async () =>
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const result = await fetchVietnamHolidays(2026, fakeOkFetch);
    expect(result.status).toBe('live');
    expect(result.holidays.some((h) => h.date === '2026-01-01')).toBe(true);
  });
});

describe('Theme Contrast & Import Validation', () => {
  it('all built-in presets pass WCAG AA contrast', () => {
    for (const preset of PRESET_THEMES) {
      const check = evaluateThemeContrast(preset.tokens);
      expect(check.valid).toBe(true);
    }
  });

  it('rejects low-contrast themes and invalid hex codes', () => {
    const badTokens = {
      ...PRESET_THEMES[0].tokens,
      background: '#FFFFFF',
      surface: '#FFFFFF',
      text: '#EEEEEE',
    };
    const check = evaluateThemeContrast(badTokens);
    expect(check.valid).toBe(false);
    expect(isValidHexColor('not-a-hex')).toBe(false);
    expect(isValidHexColor('#386B52')).toBe(true);
  });
});

describe('Backup Export & Import Validation', () => {
  it('round-trips valid backup JSON and rejects malformed or wrong schemaVersion', () => {
    const seed = createDemoSeedData(new Date('2026-12-08T09:00:00+07:00'));
    const exported = exportBackupJson(seed);
    const validated = validateBackupJson(exported);
    expect(validated.ok).toBe(true);
    if (validated.ok && validated.counts) {
      expect(validated.counts.tasks).toBe(seed.tasks.length);
      expect(validated.counts.events).toBe(seed.events.length);
    }

    const badVersion = validateBackupJson(JSON.stringify({ schemaVersion: 99 }));
    expect(badVersion.ok).toBe(false);

    const corrupt = validateBackupJson('{not valid json');
    expect(corrupt.ok).toBe(false);
  });
});
