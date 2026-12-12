import React, { useEffect, useState } from 'react';
import { Calendar, Plus, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { HolidayScheduleGroup, HolidayType } from '@/domain/types';
import { formatDateVi, getVietnamNow, parseIsoToVnLocal } from '@/domain/dateUtils';
import { solarToLunar } from '@/services/lunarProvider';
import { HOLIDAY_SCHEDULE_LABELS } from '@/api/holidaysApi';

const HOLIDAY_TYPE_LABELS: Record<HolidayType, string> = {
  public_holiday: 'Ngày lễ',
  observance: 'Ngày kỷ niệm',
  personal_leave: 'Nghỉ cá nhân',
  confirmed_leave: 'Nghỉ chính thức đã xác nhận',
};

export function HolidaysSection() {
  const holidayCache = useAppStore((s) => s.holidayCache);
  const holidayLoadingYears = useAppStore((s) => s.holidayLoadingYears);
  const manualHolidays = useAppStore((s) => s.manualHolidays);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const loadHolidaysForYear = useAppStore((s) => s.loadHolidaysForYear);
  const addManualHoliday = useAppStore((s) => s.addManualHoliday);
  const deleteManualHoliday = useAppStore((s) => s.deleteManualHoliday);
  const showToast = useAppStore((s) => s.showToast);

  const currentYear = getVietnamNow().year;
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [checkDate, setCheckDate] = useState(() => getVietnamNow().dateStr);

  // Add manual leave state
  const [leaveDate, setLeaveDate] = useState(() => getVietnamNow().dateStr);
  const [leaveName, setLeaveName] = useState('');
  const [leaveType, setLeaveType] = useState<'personal_leave' | 'confirmed_leave'>('personal_leave');
  const [blocksAvail, setBlocksAvail] = useState(false);

  const activeSchedule: HolidayScheduleGroup = settings.holidaySchedule ?? 'nha_nuoc';

  useEffect(() => {
    void loadHolidaysForYear(selectedYear, false);
  }, [selectedYear, activeSchedule, loadHolidaysForYear]);

  const yearCache = holidayCache[selectedYear];
  const isLoading = Boolean(holidayLoadingYears[selectedYear]);
  const lunarChecked = checkDate ? solarToLunar(checkDate) : null;

  const handleAddLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveDate || !leaveName.trim()) return;
    addManualHoliday({
      date: leaveDate,
      name: leaveName.trim(),
      type: leaveType,
      source: 'Người dùng tự nhập',
      confirmed: leaveType === 'confirmed_leave',
      blocksAvailability: blocksAvail,
    });
    setLeaveName('');
    showToast('Đã thêm ngày nghỉ vào lịch', { canUndo: true, type: 'success' });
  };

  return (
    <div className="space-y-5">
      {/* Layer Toggles & API Status */}
      <div className="wf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Lịch âm &amp; Ngày lễ Việt Nam</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
              Âm lịch tính toán trực tiếp trên máy (UTC+7). Ngày lễ tải từ API công khai không cần khóa và tự động dự phòng offline.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              className="wf-input w-24 py-1.5 text-xs"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Chọn năm xem ngày lễ"
            >
              {[currentYear - 1, currentYear, currentYear + 1, currentYear + 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void loadHolidaysForYear(selectedYear, true)}
              className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              {isLoading ? 'Đang tải...' : 'Làm mới'}
            </button>
          </div>
        </div>

        {/* Layer toggles */}
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showLunarDates}
              onChange={(e) => updateSettings({ showLunarDates: e.target.checked })}
            />
            <span>Hiển thị ngày Âm lịch trên lịch tuần</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showPublicHolidays}
              onChange={(e) => updateSettings({ showPublicHolidays: e.target.checked })}
            />
            <span>Hiển thị ngày lễ Việt Nam</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showPersonalLeave}
              onChange={(e) => updateSettings({ showPersonalLeave: e.target.checked })}
            />
            <span>Hiển thị ngày nghỉ cá nhân</span>
          </label>
        </div>

        {/* Schedule Group & Last Updated */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t" style={{ borderColor: 'var(--wf-border)' }}>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--wf-muted)' }}>
              Đối tượng áp dụng lịch nghỉ (Dorabot API)
            </label>
            <select
              className="wf-input text-xs py-1.5"
              value={activeSchedule}
              onChange={(e) => {
                const next = e.target.value as HolidayScheduleGroup;
                updateSettings({ holidaySchedule: next });
                setTimeout(() => void loadHolidaysForYear(selectedYear, true), 0);
              }}
            >
              {(Object.keys(HOLIDAY_SCHEDULE_LABELS) as HolidayScheduleGroup[]).map((key) => (
                <option key={key} value={key}>
                  {HOLIDAY_SCHEDULE_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          {yearCache && (
            <div className="flex flex-col justify-end text-xs" style={{ color: 'var(--wf-muted)' }}>
              <div>
                Nguồn: <strong style={{ color: 'var(--wf-text)' }}>{yearCache.provider}</strong>
              </div>
              <div>
                Cập nhật lần cuối:{' '}
                <strong>
                  {formatDateVi(parseIsoToVnLocal(yearCache.fetchedAt).dateStr)} ·{' '}
                  {parseIsoToVnLocal(yearCache.fetchedAt).timeStr}
                </strong>
              </div>
            </div>
          )}
        </div>

        {/* Status Banner */}
        {yearCache && (
          <div
            className="p-3 rounded-xl border text-xs flex items-start gap-2.5"
            style={{
              backgroundColor: 'var(--wf-surface-muted)',
              borderColor: yearCache.status === 'live' ? 'var(--wf-border)' : 'var(--wf-warning)',
            }}
          >
            {yearCache.status !== 'live' ? (
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--wf-warning)' }} />
            ) : (
              <Calendar className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--wf-primary)' }} />
            )}
            <div>
              <div className="font-semibold">
                Nguồn năm {selectedYear}: {yearCache.provider}
              </div>
              {yearCache.errorMessage && (
                <div className="mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                  {yearCache.errorMessage}
                </div>
              )}
              <div className="mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                Lưu ý: Dữ liệu ngày lễ không thay thế thông báo lịch nghỉ bù chính thức của cơ quan/trường học.
              </div>
            </div>
          </div>
        )}

        {/* Year Holidays List */}
        {yearCache && yearCache.holidays.length > 0 && (
          <div className="divide-y max-h-60 overflow-y-auto" style={{ borderColor: 'var(--wf-border)' }}>
            {yearCache.holidays.map((h) => {
              const lunar = solarToLunar(h.date);
              return (
                <div key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold">{h.name}</span>
                  </div>
                  <div className="text-right shrink-0" style={{ color: 'var(--wf-muted)' }}>
                    {formatDateVi(h.date)} · {lunar.label}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lunar Date Converter */}
      <div className="wf-card p-5 space-y-3">
        <h3 className="text-sm font-bold">Tra cứu nhanh Dương lịch → Âm lịch (UTC+7)</h3>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            className="wf-input w-48"
            value={checkDate}
            onChange={(e) => setCheckDate(e.target.value)}
          />
          {lunarChecked && (
            <div className="text-sm">
              Âm lịch:{' '}
              <strong style={{ color: 'var(--wf-primary)' }}>
                Ngày {lunarChecked.day} tháng {lunarChecked.month}
                {lunarChecked.isLeap ? ' (nhuận)' : ''} năm {lunarChecked.year}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Personal / Confirmed Leave Manager */}
      <div className="wf-card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold">Ngày nghỉ cá nhân &amp; lịch nghỉ đã xác nhận</h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
            Tự thêm lịch nghỉ phép hoặc lịch nghỉ chính thức của công ty/trường.
          </p>
        </div>

        <form onSubmit={handleAddLeave} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-3">
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Ngày
            </label>
            <input
              type="date"
              className="wf-input"
              value={leaveDate}
              onChange={(e) => setLeaveDate(e.target.value)}
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Tên ngày nghỉ
            </label>
            <input
              type="text"
              className="wf-input"
              placeholder="VD: Nghỉ phép năm, Nghỉ bù lễ..."
              value={leaveName}
              onChange={(e) => setLeaveName(e.target.value)}
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
              Loại
            </label>
            <select
              className="wf-input"
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as 'personal_leave' | 'confirmed_leave')}
            >
              <option value="personal_leave">Nghỉ cá nhân</option>
              <option value="confirmed_leave">Nghỉ chính thức</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="wf-btn-primary w-full py-2 text-xs inline-flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" />
              Thêm
            </button>
          </div>
          <div className="sm:col-span-12">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--wf-muted)' }}>
              <input
                type="checkbox"
                checked={blocksAvail}
                onChange={(e) => setBlocksAvail(e.target.checked)}
              />
              <span>Đánh dấu ngày này không có khung giờ trống khả dụng</span>
            </label>
          </div>
        </form>

        {manualHolidays.length > 0 && (
          <div className="divide-y" style={{ borderColor: 'var(--wf-border)' }}>
            {manualHolidays.map((h) => (
              <div key={h.id} className="py-2 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold">{h.name}</span>
                  <span className="ml-2" style={{ color: 'var(--wf-muted)' }}>
                    {formatDateVi(h.date)} · {HOLIDAY_TYPE_LABELS[h.type]}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => deleteManualHoliday(h.id)}
                  className="p-1 cursor-pointer"
                  style={{ color: 'var(--wf-danger)' }}
                  aria-label={`Xóa ${h.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
