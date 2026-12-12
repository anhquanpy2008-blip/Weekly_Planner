export const API_ENDPOINTS = {
  ai: {
    status: '/api/ai/status',
    statusCheck: '/api/ai/status?check=1',
    smartParse: '/api/ai/smart-parse',
    defaultModel: 'openai/gpt-oss-120b',
  },
  sync: {
    account: '/api/account',
    sync: '/api/sync',
    telegramLink: '/api/telegram/link',
  },
  holidays: {
    dorabot: (year: number, schedule: string) =>
      `https://dorabot.io/lich-am/api/ngay-le.php?nam=${encodeURIComponent(String(year))}&doi_tuong=${encodeURIComponent(schedule)}`,
    openWorkdays: (year: number) =>
      `https://openworkdays.com/api/v1/vn/${encodeURIComponent(String(year))}.json`,
  },
} as const;

export const API_TIMEOUTS_MS = {
  groqChat: 25_000,
  groqModels: 12_000,
  holidays: 8_000,
  cloudSync: 15_000,
} as const;
