import { beforeEach, describe, expect, it } from 'vitest';
import { parseLocalSmartInput } from '@/features/smart-input/parsers/localParser';
import { parseWithGroqAi } from '@/features/smart-input/parsers/aiParser';
import {
  GroqApiError,
  testGroqConnection,
} from '@/api/groqApi';
import { annotateImportConflicts } from '@/features/smart-input/utils/conflictDetection';
import { buildSmartImportPayload } from '@/features/smart-input/services/importService';
import {
  fetchVietnamHolidays,
  parseDorabotPayload,
  parseOpenWorkdaysPayload,
} from '@/api/holidaysApi';
import { useAppStore } from '@/store/appStore';
import type { ParseContext } from '@/features/smart-input/types';

const CTX: ParseContext = {
  selectedWeekStart: '2026-12-07', // Monday
  todayDate: '2026-12-08', // Tuesday
  timeZone: 'Asia/Ho_Chi_Minh',
};

describe('V2 Offline Smart Input Parser', () => {
  it('parses a full Monday-to-Friday Vietnamese weekly schedule with multiple blocks', () => {
    const input = `Thứ 2 đến thứ 6:
8h–12h làm việc tại công ty.
13h–17h30 làm việc.

Thứ 2, 4, 6:
18h–19h tập gym.

Thứ 3:
20h–22h học tiếng Anh.

Chủ nhật:
Nghỉ ngơi và chuẩn bị cho tuần tiếp theo.`;

    const res = parseLocalSmartInput(input, CTX);
    expect(res.source).toBe('local');
    // 5 morning + 5 afternoon + 3 gym + 1 English + 1 Sunday allDay = 15 events
    expect(res.events).toHaveLength(15);
    expect(res.events.some((e) => e.title.includes('tập gym') && e.categoryKind === 'health')).toBe(true);
    expect(res.events.some((e) => e.date === '2026-12-13' && e.allDay === true)).toBe(true);
    expect(res.events.every((e) => e.recurrence === null)).toBe(true);
  });

  it('splits lunch breaks into morning and afternoon blocks', () => {
    const input = 'Thứ 2 đến thứ 6 làm việc từ 8h đến 17h, nghỉ trưa từ 12h đến 13h.';
    const res = parseLocalSmartInput(input, CTX);
    expect(res.events).toHaveLength(10); // 5 days * 2 blocks
    const monBlocks = res.events.filter((e) => e.date === '2026-12-07');
    expect(monBlocks).toHaveLength(2);
    expect(monBlocks[0].startTime).toBe('08:00');
    expect(monBlocks[0].endTime).toBe('12:00');
    expect(monBlocks[1].startTime).toBe('13:00');
    expect(monBlocks[1].endTime).toBe('17:00');
  });

  it('parses structured TASK syntax, relative dates, priorities, and preserves unresolved lines', () => {
    const input = `TASK Nộp báo cáo | T6 | high
TASK Đọc tài liệu | tomorrow | low
Dòng này hoàn toàn không có cấu trúc lịch trình gì cả`;

    const res = parseLocalSmartInput(input, CTX);
    expect(res.tasks).toHaveLength(2);
    expect(res.tasks[0].dueDate).toBe('2026-12-11'); // Friday of 2026-12-07 week
    expect(res.tasks[0].priority).toBe('high');
    expect(res.tasks[1].dueDate).toBe('2026-12-09'); // tomorrow from 2026-12-08
    expect(res.tasks[1].priority).toBe('low');
    expect(res.unresolvedLines).toHaveLength(1);
  });

  it('creates recurring rule only when user explicitly requests weekly recurrence', () => {
    const input = 'T2-T6 08:00-12:00 Làm việc hàng tuần';
    const res = parseLocalSmartInput(input, CTX);
    expect(res.events).toHaveLength(1);
    expect(res.events[0].recurrence).not.toBeNull();
    expect(res.events[0].recurrence?.weekdays).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('V2 Groq AI Parser & Error Handling (Mocked /api/ai/*)', () => {
  it('calls POST /api/ai/smart-parse and normalizes structured JSON response', async () => {
    const mockAiJson = {
      events: [
        {
          title: 'Làm việc',
          daysOfWeek: [1, 2, 3, 4, 5],
          startTime: '08:00',
          endTime: '12:00',
          category: 'work',
          recurrence: null,
        },
      ],
      tasks: [
        {
          title: 'Nộp báo cáo',
          dueDate: '2026-12-11',
          priority: 'high',
          category: 'work',
          estimatedMinutes: 120,
          status: 'todo',
        },
      ],
      notes: [],
      warnings: [],
      unresolved: [],
    };

    let calledUrl = '';
    let sentBody = '';
    const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      calledUrl = String(input);
      sentBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          content: JSON.stringify(mockAiJson),
          model: 'qwen/qwen3.8-27b',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const res = await parseWithGroqAi('Lịch tuần làm việc', CTX, {
      fetchImpl: fakeFetch,
    });

    expect(calledUrl).toBe('/api/ai/smart-parse');
    expect(JSON.parse(sentBody)).toEqual({
      input: 'Lịch tuần làm việc',
      ctx: {
        todayDate: CTX.todayDate,
        selectedWeekStart: CTX.selectedWeekStart,
      },
    });
    expect(res.source).toBe('ai');
    expect(res.events).toHaveLength(5);
    expect(res.tasks).toHaveLength(1);
    expect(res.tasks[0].estimateMinutes).toBe(120);
  });

  it('handles missing key, invalid key, HTTP 429, and invalid JSON gracefully', async () => {
    await expect(
      parseWithGroqAi('test', CTX, {
        fetchImpl: async () =>
          new Response(JSON.stringify({ errorCode: 'MISSING_KEY', message: 'Missing key' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
      }),
    ).rejects.toMatchObject({ code: 'MISSING_KEY' });

    await expect(
      parseWithGroqAi('test', CTX, {
        fetchImpl: async () =>
          new Response(JSON.stringify({ errorCode: 'INVALID_KEY', message: 'Bad key' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
          }),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_KEY' });

    await expect(
      parseWithGroqAi('test', CTX, {
        fetchImpl: async () =>
          new Response(JSON.stringify({ errorCode: 'RATE_LIMIT', message: 'Rate limit' }), {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          }),
      }),
    ).rejects.toMatchObject({ code: 'RATE_LIMIT' });

    await expect(
      parseWithGroqAi('test', CTX, {
        fetchImpl: async () =>
          new Response(JSON.stringify({ content: '{bad json', model: 'qwen/qwen3.8-27b' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      }),
    ).rejects.toBeInstanceOf(GroqApiError);
  });

  it('tests Groq connection via /api/ai/status?check=1 endpoint', async () => {
    let calledUrl = '';
    const okRes = await testGroqConnection({
      fetchImpl: async (input) => {
        calledUrl = String(input);
        return new Response(
          JSON.stringify({
            ok: true,
            configured: true,
            model: 'qwen/qwen3.8-27b',
            modelAvailable: true,
            availableModelsCount: 12,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    expect(calledUrl).toBe('/api/ai/status?check=1');
    expect(okRes.ok).toBe(true);
    expect(okRes.modelAvailable).toBe(true);
  });
});

describe('V2 Conflict Detection, Batch Import & Undo', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.getState().clearAllData();
  });

  it('detects duplicate & overlapping events and supports atomic bulk import + Undo', () => {
    const store = useAppStore.getState();
    store.addEvent({
      title: 'Làm việc',
      categoryId: 'work',
      allDay: false,
      start: '2026-12-07T08:00:00+07:00',
      end: '2026-12-07T12:00:00+07:00',
      busy: true,
    });

    const parsed = parseLocalSmartInput(
      `T2 08:00-12:00 Làm việc\nT3 09:00-11:00 Học React\nTASK Nộp báo cáo | T6 | high`,
      CTX,
    );
    const annotated = annotateImportConflicts(parsed.events, {
      events: useAppStore.getState().events,
      weeklyRules: [],
      eventExceptions: [],
      templates: [],
      assignments: [],
      templateExceptions: [],
    });

    // T2 08-12 is exact duplicate -> defaults to 'skip'
    expect(annotated[0].conflicts[0]?.kind).toBe('duplicate');
    expect(annotated[0].conflictAction).toBe('skip');
    expect(annotated[1].conflicts).toHaveLength(0);

    const payload = buildSmartImportPayload(
      annotated,
      parsed.tasks,
      parsed.notes,
      useAppStore.getState().categories,
      CTX.selectedWeekStart,
    );
    expect(payload.newEvents).toHaveLength(1);
    expect(payload.skippedCount).toBe(1);
    expect(payload.newTasks).toHaveLength(1);

    useAppStore.getState().applySmartImportBatch(payload, 'Smart Input Test');
    expect(useAppStore.getState().events).toHaveLength(2);
    expect(useAppStore.getState().tasks).toHaveLength(1);

    // Undo restores previous state cleanly
    useAppStore.getState().undo();
    expect(useAppStore.getState().events).toHaveLength(1);
    expect(useAppStore.getState().tasks).toHaveLength(0);
  });
});

describe('V2 Vietnam Holiday Service (Dorabot -> OpenWorkdays -> Offline)', () => {
  it('parses Dorabot schema with official holidays, compensatory days, and swaps', () => {
    const dorabotSample = {
      thanh_cong: true,
      nam: 2026,
      ky_nghi: [
        {
          ma: 'tet_duong',
          ten: 'Tết Dương lịch',
          ngay_le: ['2026-01-01'],
          nghi_bu: [],
          hoan_doi: [{ nghi: '2026-01-02', lam_bu: '2026-01-10' }],
          du_kien: false,
          nguon: { so: 'TB 12590/TB-BNV' },
        },
        {
          ma: 'gio_to',
          ten: 'Giỗ Tổ Hùng Vương',
          ngay_le: ['2026-04-26'],
          nghi_bu: ['2026-04-27'],
          hoan_doi: [],
          du_kien: false,
        },
      ],
    };

    const items = parseDorabotPayload(dorabotSample, 2026);
    expect(items.some((h) => h.date === '2026-01-01' && h.confirmed)).toBe(true);
    expect(items.some((h) => h.date === '2026-01-02' && h.name.includes('Hoán đổi'))).toBe(true);
    expect(items.some((h) => h.date === '2026-04-27' && h.name.includes('Nghỉ bù'))).toBe(true);
  });

  it('fails over from Dorabot to OpenWorkdays and translates names to Vietnamese', async () => {
    const fakeFetch = async (url: string) => {
      if (url.includes('dorabot.io')) {
        return new Response('Server Error', { status: 500 });
      }
      return new Response(
        JSON.stringify({
          country: 'Vietnam',
          code: 'VN',
          year: 2026,
          holidays: [
            { date: '2026-01-01', name: "New Year's Day" },
            { date: '2026-04-30', name: 'Liberation Day/Reunification Day' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const cache = await fetchVietnamHolidays(2026, fakeFetch);
    expect(cache.status).toBe('live');
    expect(cache.provider).toContain('OpenWorkdays');
    expect(cache.holidays.some((h) => h.name === 'Tết Dương lịch')).toBe(true);
    expect(cache.holidays.some((h) => h.name.includes('30/4'))).toBe(true);
  });

  it('falls back to offline local Vietnam holidays when both APIs fail', async () => {
    const failFetch = async () => new Response('Down', { status: 503 });
    const cache = await fetchVietnamHolidays(2026, failFetch);
    expect(cache.status).toBe('fallback');
    expect(cache.provider).toContain('Offline');
    expect(cache.holidays.some((h) => h.date === '2026-02-17')).toBe(true);
  });

  it('validates OpenWorkdays adapter directly', () => {
    const list = parseOpenWorkdaysPayload(
      {
        code: 'VN',
        year: 2027,
        holidays: [{ date: '2027-02-06', name: 'Lunar New Year' }],
      },
      2027,
    );
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Mùng 1 Tết Nguyên đán');
  });
});
