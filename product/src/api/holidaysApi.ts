import { z } from 'zod';
import type {
  Holiday,
  HolidayScheduleGroup,
  HolidayYearCache,
} from '@/domain/types';
import { formatDateVi, isValidDateOnly } from '@/domain/dateUtils';
import { lunarToSolar } from '@/services/lunarProvider';
import { API_ENDPOINTS, API_TIMEOUTS_MS } from '@/api/config';
import { createTimeoutSignal } from '@/api/httpClient';

export const HOLIDAY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const HOLIDAY_SCHEDULE_LABELS: Record<HolidayScheduleGroup, string> = {
  nha_nuoc: 'Cơ quan nhà nước (nghỉ T7, CN & hoán đổi)',
  doanh_nghiep_t7cn: 'Doanh nghiệp nghỉ T7 + CN',
  doanh_nghiep_cn: 'Doanh nghiệp chỉ nghỉ CN',
};

// --- Zod schemas for live provider responses ---

const dorabotSwapSchema = z.object({
  nghi: z.string(),
  lam_bu: z.string().optional(),
});

const dorabotHolidayGroupSchema = z.object({
  ma: z.string().optional(),
  ten: z.string(),
  tu: z.string().optional(),
  den: z.string().optional(),
  ngay_le: z.array(z.string()).optional().default([]),
  nghi_bu: z.array(z.string()).optional().default([]),
  hoan_doi: z.array(dorabotSwapSchema).optional().default([]),
  du_kien: z.boolean().optional().default(false),
  nguon: z
    .object({
      so: z.string().optional(),
      url: z.string().optional(),
    })
    .optional(),
});

const dorabotResponseSchema = z.object({
  thanh_cong: z.boolean(),
  nam: z.number(),
  ky_nghi: z.array(dorabotHolidayGroupSchema),
  doi_tuong: z.string().optional(),
  phien_ban_du_lieu: z.string().optional(),
});

const openWorkdaysItemSchema = z.object({
  date: z.string(),
  name: z.string(),
  weekday: z.string().optional(),
  observed: z.boolean().optional(),
});

const openWorkdaysResponseSchema = z.object({
  country: z.string().optional(),
  code: z.string().optional(),
  year: z.number(),
  holidays: z.array(openWorkdaysItemSchema),
});

export interface HolidayFetchFn {
  (input: string, init?: RequestInit): Promise<Response>;
}

/**
 * Translate common English holiday names from OpenWorkdays into natural Vietnamese.
 */
export function translateHolidayNameToVi(englishName: string): string {
  const lower = englishName.toLowerCase();
  if (lower.includes("new year's day")) return 'Tết Dương lịch';
  if (lower.includes("lunar new year's eve")) return 'Giao thừa Tết Nguyên đán';
  if (lower.includes('second day of lunar new year')) return 'Mùng 2 Tết Nguyên đán';
  if (lower.includes('third day of lunar new year')) return 'Mùng 3 Tết Nguyên đán';
  if (lower.includes('fourth day of lunar new year')) return 'Mùng 4 Tết Nguyên đán';
  if (lower.includes('fifth day of lunar new year')) return 'Mùng 5 Tết Nguyên đán';
  if (lower.includes('lunar new year')) return 'Mùng 1 Tết Nguyên đán';
  if (lower.includes('hung king')) return 'Giỗ Tổ Hùng Vương (10/3 ÂL)';
  if (lower.includes('liberation') || lower.includes('reunification')) {
    return 'Ngày Giải phóng miền Nam 30/4';
  }
  if (lower.includes('labor day') || lower.includes('labour day')) {
    return 'Ngày Quốc tế Lao động 1/5';
  }
  if (lower.includes('national day')) return 'Ngày Quốc khánh 2/9';
  if (lower.includes('cultural day')) return 'Ngày Văn hóa Việt Nam 24/11';
  if (lower.includes('substituted') || lower.includes('day off')) {
    return `Nghỉ hoán đổi (${englishName})`;
  }
  return englishName;
}

/**
 * Compute Vietnam fixed & lunar dates locally (UTC+7).
 * Clearly marked as estimated/offline so unofficial schedules are never misrepresented as official decrees.
 */
export function computeLocalVietnamHolidays(year: number): Holiday[] {
  const items: Holiday[] = [
    {
      id: `offline-${year}-01-01`,
      date: `${year}-01-01`,
      name: 'Tết Dương lịch',
      localName: 'Tết Dương lịch',
      type: 'public_holiday',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Cố định)',
      confirmed: false,
    },
    {
      id: `offline-${year}-04-30`,
      date: `${year}-04-30`,
      name: 'Ngày Giải phóng miền Nam 30/4',
      localName: 'Ngày Giải phóng miền Nam 30/4',
      type: 'public_holiday',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Cố định)',
      confirmed: false,
    },
    {
      id: `offline-${year}-05-01`,
      date: `${year}-05-01`,
      name: 'Ngày Quốc tế Lao động 1/5',
      localName: 'Ngày Quốc tế Lao động 1/5',
      type: 'public_holiday',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Cố định)',
      confirmed: false,
    },
    {
      id: `offline-${year}-09-02`,
      date: `${year}-09-02`,
      name: 'Ngày Quốc khánh 2/9',
      localName: 'Ngày Quốc khánh 2/9',
      type: 'public_holiday',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Cố định)',
      confirmed: false,
    },
  ];

  const tetDate = lunarToSolar(1, 1, year, false);
  if (tetDate && tetDate.startsWith(`${year}-`)) {
    items.push({
      id: `offline-${year}-tet`,
      date: tetDate,
      name: 'Mùng 1 Tết Nguyên đán (Âm lịch)',
      localName: 'Mùng 1 Tết Nguyên đán',
      type: 'public_holiday',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Âm lịch VN UTC+7)',
      confirmed: false,
    });
  }

  const hungKingsDate = lunarToSolar(10, 3, year, false);
  if (hungKingsDate && hungKingsDate.startsWith(`${year}-`)) {
    items.push({
      id: `offline-${year}-hung-kings`,
      date: hungKingsDate,
      name: 'Giỗ Tổ Hùng Vương (10/3 ÂL)',
      localName: 'Giỗ Tổ Hùng Vương',
      type: 'public_holiday',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Âm lịch VN UTC+7)',
      confirmed: false,
    });
  }

  const midAutumnDate = lunarToSolar(15, 8, year, false);
  if (midAutumnDate && midAutumnDate.startsWith(`${year}-`)) {
    items.push({
      id: `offline-${year}-mid-autumn`,
      date: midAutumnDate,
      name: 'Tết Trung Thu (15/8 ÂL)',
      localName: 'Tết Trung Thu',
      type: 'observance',
      status: 'estimated',
      source: 'Dữ liệu dự phòng nội bộ (Âm lịch VN UTC+7)',
      confirmed: false,
    });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}

export function deduplicateHolidays(holidays: Holiday[]): Holiday[] {
  const seen = new Map<string, Holiday>();
  for (const h of holidays) {
    const key = `${h.date}::${h.type}`;
    if (!seen.has(key)) {
      seen.set(key, h);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Primary Adapter: Dorabot API (https://dorabot.io/lich-am/api/ngay-le.php?nam=YEAR&doi_tuong=SCHEDULE)
 */
export function parseDorabotPayload(payload: unknown, year: number): Holiday[] {
  const parsed = dorabotResponseSchema.safeParse(payload);
  if (!parsed.success || !parsed.data.thanh_cong) {
    throw new Error('Phản hồi Dorabot không hợp lệ.');
  }

  const result: Holiday[] = [];
  for (const group of parsed.data.ky_nghi) {
    const status = group.du_kien ? 'estimated' : 'confirmed';
    const confirmed = !group.du_kien;
    const sourceDetail = group.nguon?.so;

    for (const date of group.ngay_le) {
      if (!isValidDateOnly(date) || !date.startsWith(`${year}-`)) continue;
      result.push({
        id: `dorabot-${date}-${group.ma ?? 'le'}`,
        date,
        name: group.ten,
        localName: group.ten,
        type: 'public_holiday',
        status,
        source: 'Dorabot API (dorabot.io)',
        sourceDetail,
        confirmed,
      });
    }

    for (const date of group.nghi_bu) {
      if (!isValidDateOnly(date) || !date.startsWith(`${year}-`)) continue;
      result.push({
        id: `dorabot-bu-${date}-${group.ma ?? 'bu'}`,
        date,
        name: `${group.ten} (Nghỉ bù)`,
        localName: `${group.ten} (Nghỉ bù)`,
        type: 'public_holiday',
        status,
        source: 'Dorabot API (dorabot.io)',
        sourceDetail,
        confirmed,
      });
    }

    for (const swap of group.hoan_doi) {
      if (!isValidDateOnly(swap.nghi) || !swap.nghi.startsWith(`${year}-`)) continue;
      const makeUp =
        swap.lam_bu && isValidDateOnly(swap.lam_bu) ? ` — làm bù ${formatDateVi(swap.lam_bu)}` : '';
      result.push({
        id: `dorabot-swap-${swap.nghi}-${group.ma ?? 'swap'}`,
        date: swap.nghi,
        name: `${group.ten} (Hoán đổi${makeUp})`,
        localName: `${group.ten} (Nghỉ hoán đổi)`,
        type: 'public_holiday',
        status,
        source: 'Dorabot API (dorabot.io)',
        sourceDetail,
        confirmed,
      });
    }
  }

  // Add Mid-Autumn observance (15/8 lunar) for cultural completeness
  const midAutumnDate = lunarToSolar(15, 8, year, false);
  if (midAutumnDate && midAutumnDate.startsWith(`${year}-`)) {
    result.push({
      id: `lunar-${year}-mid-autumn`,
      date: midAutumnDate,
      name: 'Tết Trung Thu (15/8 ÂL)',
      localName: 'Tết Trung Thu',
      type: 'observance',
      status: 'confirmed',
      source: 'Âm lịch VN (UTC+7)',
      confirmed: true,
    });
  }

  return deduplicateHolidays(result);
}

/**
 * Secondary Adapter: OpenWorkdays API (https://openworkdays.com/api/v1/vn/YEAR.json)
 */
export function parseOpenWorkdaysPayload(payload: unknown, year: number): Holiday[] {
  const parsed = openWorkdaysResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error('Phản hồi OpenWorkdays không hợp lệ.');
  }
  if (parsed.data.code && parsed.data.code.toUpperCase() !== 'VN') {
    throw new Error('Dữ liệu OpenWorkdays không thuộc Việt Nam.');
  }

  const result: Holiday[] = [];
  for (const item of parsed.data.holidays) {
    if (!isValidDateOnly(item.date) || !item.date.startsWith(`${year}-`)) continue;
    const viName = translateHolidayNameToVi(item.name);
    const display = item.observed ? `${viName} (Nghỉ bù)` : viName;
    result.push({
      id: `openworkdays-${item.date}-${item.observed ? 'obs' : 'pub'}`,
      date: item.date,
      name: display,
      localName: display,
      type: 'public_holiday',
      status: 'confirmed',
      source: 'OpenWorkdays API (openworkdays.com)',
      confirmed: true,
    });
  }

  return deduplicateHolidays(result);
}

async function fetchJsonWithTimeout(url: string, fetchImpl: HolidayFetchFn): Promise<unknown> {
  const { signal, cleanup } = createTimeoutSignal(API_TIMEOUTS_MS.holidays);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    cleanup();
  }
}

/**
 * Multi-provider Vietnam Holiday Service:
 * 1. Primary: Dorabot API (supports schedule group: nha_nuoc / doanh_nghiep_t7cn / doanh_nghiep_cn)
 * 2. Secondary: OpenWorkdays API
 * 3. Previous Valid Cache (if provided & matches year)
 * 4. Bundled Offline Fallback (fixed + UTC+7 lunar dates)
 */
export async function fetchVietnamHolidays(
  year: number,
  fetchImpl: HolidayFetchFn = fetch,
  options?: {
    schedule?: HolidayScheduleGroup;
    previousValidCache?: HolidayYearCache;
  },
): Promise<HolidayYearCache> {
  const schedule = options?.schedule ?? 'nha_nuoc';
  const nowIso = new Date().toISOString();
  const errors: string[] = [];

  // 1. Primary: Dorabot
  try {
    const dorabotUrl = API_ENDPOINTS.holidays.dorabot(year, schedule);
    const raw = await fetchJsonWithTimeout(dorabotUrl, fetchImpl);
    const holidays = parseDorabotPayload(raw, year);
    if (holidays.length > 0) {
      return {
        year,
        schedule,
        fetchedAt: nowIso,
        provider: 'Dorabot API (dorabot.io)',
        status: 'live',
        holidays,
      };
    }
    errors.push('Dorabot trả về danh sách trống.');
  } catch (err) {
    errors.push(`Dorabot: ${err instanceof Error ? err.message : 'Lỗi kết nối'}`);
  }

  // 2. Secondary: OpenWorkdays
  try {
    const owUrl = API_ENDPOINTS.holidays.openWorkdays(year);
    const raw = await fetchJsonWithTimeout(owUrl, fetchImpl);
    const holidays = parseOpenWorkdaysPayload(raw, year);
    if (holidays.length > 0) {
      return {
        year,
        schedule,
        fetchedAt: nowIso,
        provider: 'OpenWorkdays API (openworkdays.com)',
        status: 'live',
        errorMessage: `Nguồn chính Dorabot không khả dụng (${errors[0]}). Đã tự động chuyển sang OpenWorkdays.`,
        holidays,
      };
    }
    errors.push('OpenWorkdays trả về danh sách trống.');
  } catch (err) {
    errors.push(`OpenWorkdays: ${err instanceof Error ? err.message : 'Lỗi kết nối'}`);
  }

  // 3. Previous valid cache if available
  if (
    options?.previousValidCache &&
    options.previousValidCache.year === year &&
    options.previousValidCache.status === 'live' &&
    options.previousValidCache.holidays.length > 0
  ) {
    return {
      ...options.previousValidCache,
      errorMessage: `Không thể làm mới trực tuyến (${errors.join(' | ')}). Đang giữ nguyên bản đệm hợp lệ gần nhất.`,
    };
  }

  // 4. Offline Fallback
  return {
    year,
    schedule,
    fetchedAt: nowIso,
    provider: 'Dữ liệu dự phòng nội bộ (Offline)',
    status: 'fallback',
    errorMessage: `Không thể tải API trực tuyến (${errors.join(' | ')}). Đang hiển thị ngày lễ cố định & âm lịch tính toán tại máy (dự kiến).`,
    holidays: computeLocalVietnamHolidays(year),
  };
}

export function isHolidayCacheFresh(
  cache: HolidayYearCache | undefined,
  schedule: HolidayScheduleGroup = 'nha_nuoc',
  nowMs = Date.now(),
): boolean {
  if (!cache) return false;
  if (cache.schedule && cache.schedule !== schedule) return false;
  const fetchedMs = Date.parse(cache.fetchedAt);
  if (Number.isNaN(fetchedMs)) return false;
  return nowMs - fetchedMs < HOLIDAY_CACHE_TTL_MS && cache.status === 'live';
}
