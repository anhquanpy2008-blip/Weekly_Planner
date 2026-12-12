import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  FileText,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Play,
  Plus,
  Settings,
  Sun,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import { applyThemeToDocument, PRESET_THEMES } from '@/styles/tokens';
import { getVietnamNow } from '@/domain/dateUtils';
import { ToastBar } from '@/components/ui/ToastBar';
import { QuickAddModal } from '@/components/ui/QuickAddModal';
import { SmartInputDialog } from '@/features/smart-input/components/SmartInputDialog';
import { FocusTimerBar } from '@/features/timer/FocusTimerBar';
import { BackupReminderBanner } from '@/components/ui/BackupReminderBanner';
import { ThemeBackdrop } from '@/components/theme/ThemeBackdrop';

const NAV_ITEMS = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
  { to: '/planner', label: 'Lịch tuần', icon: CalendarDays, end: false },
  { to: '/tasks', label: 'Công việc', icon: CheckSquare, end: false },
  { to: '/notes', label: 'Ghi chú', icon: FileText, end: false },
  { to: '/goals', label: 'Mục tiêu', icon: Target, end: false },
  { to: '/analytics', label: 'Thống kê', icon: BarChart3, end: false },
  { to: '/settings', label: 'Cài đặt', icon: Settings, end: false },
];

function WeekFlowMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1.5"
        y="2.5"
        width="19"
        height="17"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <line x1="7.5" y1="2.5" x2="7.5" y2="19.5" stroke="currentColor" strokeWidth="1.2" opacity="0.35" />
      <line x1="14.5" y1="2.5" x2="14.5" y2="19.5" stroke="currentColor" strokeWidth="1.2" opacity="0.35" />
      <rect x="9.5" y="6" width="3" height="7" rx="1" fill="var(--wf-primary)" />
    </svg>
  );
}

export function AppLayout() {
  const settings = useAppStore((s) => s.settings);
  const themes = useAppStore((s) => s.themes);
  const previewTheme = useAppStore((s) => s.previewTheme);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setQuickAddModalOpen = useAppStore((s) => s.setQuickAddModalOpen);
  const loadHolidaysForYear = useAppStore((s) => s.loadHolidaysForYear);
  const timerStatus = useAppStore((s) => s.timer.status);
  const timerWidgetOpen = useAppStore((s) => s.timerWidgetOpen);
  const setTimerWidgetOpen = useAppStore((s) => s.setTimerWidgetOpen);
  const setTimerExpanded = useAppStore((s) => s.setTimerExpanded);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const effectiveDark =
    settings.themeMode === 'dark' || (settings.themeMode === 'system' && systemPrefersDark);

  const savedActiveTheme =
    themes.find((t) => t.id === (effectiveDark ? settings.darkThemeId : settings.lightThemeId)) ??
    themes.find((t) => t.mode === (effectiveDark ? 'dark' : 'light')) ??
    PRESET_THEMES[0];

  const activeTheme = previewTheme ?? savedActiveTheme;

  const hasAnimatedBackground = Boolean(
    activeTheme.background &&
      activeTheme.background.kind !== 'none' &&
      activeTheme.background.source &&
      (activeTheme.background.isAnimated ||
        activeTheme.background.kind === 'video' ||
        activeTheme.background.kind === 'preset'),
  );

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    const currentYear = getVietnamNow().year;
    void loadHolidaysForYear(currentYear);
  }, [loadHolidaysForYear]);

  const toggleQuickDark = () => {
    setThemeMode(effectiveDark ? 'light' : 'dark');
  };

  return (
    <div
      className="min-h-screen flex flex-col md:flex-row relative"
      style={{ backgroundColor: 'var(--wf-bg)', color: 'var(--wf-text)' }}
    >
      {/* Fullscreen Custom Theme Backdrop (static image / video / ambient preset) */}
      <ThemeBackdrop
        background={activeTheme.background}
        variant="fullscreen"
        paused={Boolean(settings.pauseThemeAnimation)}
      />

      {/* Desktop Sidebar */}
      <aside
        className="wf-sidebar-surface hidden md:flex md:flex-col md:w-[244px] md:shrink-0 border-r sticky top-0 h-screen z-10"
        style={{
          backgroundColor: 'var(--wf-sidebar)',
          borderColor: 'var(--wf-border)',
        }}
        aria-label="Điều hướng chính"
      >
        <div className="px-4 pt-5 pb-4 flex items-center gap-2.5">
          <WeekFlowMark />
          <span className="font-semibold text-[16px] leading-none tracking-[-0.01em]">
            WeekFlow
          </span>
        </div>

        <div className="px-4 mt-4 mb-2">
          <span className="text-xs font-normal" style={{ color: 'var(--wf-muted)' }}>
            Không gian cá nhân
          </span>
        </div>

        <nav className="flex-1 px-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className="relative flex items-center gap-2.5 h-9 px-3 rounded-lg text-[14px] font-medium transition-[background-color,color,border-color] duration-150"
                style={({ isActive }) => ({
                  backgroundColor: isActive ? 'var(--wf-surface)' : 'transparent',
                  color: isActive ? 'var(--wf-text)' : 'var(--wf-muted)',
                  border: isActive ? '1px solid var(--wf-border)' : '1px solid transparent',
                  boxShadow: isActive ? 'var(--wf-shadow-sm)' : 'none',
                })}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        className="absolute left-0 top-1/2 -translate-y-1/2 w-[2.5px] h-4 rounded-r-full"
                        style={{ backgroundColor: 'var(--wf-primary)' }}
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className="w-4 h-4 shrink-0"
                      strokeWidth={1.5}
                      style={{ color: isActive ? 'var(--wf-primary)' : 'var(--wf-muted)' }}
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div
          className="px-4 py-3 border-t flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--wf-border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--wf-primary)' }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">Lưu trên thiết bị</div>
              <div className="text-[11px] wf-mono truncate" style={{ color: 'var(--wf-muted)' }}>
                UTC+7 · Cục bộ
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setTimerWidgetOpen(!timerWidgetOpen);
              if (!timerWidgetOpen) setTimerExpanded(true);
            }}
            aria-label="Mở bộ bấm giờ tập trung"
            title="Bấm giờ tập trung"
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition-[background-color,border-color] duration-150"
            style={{
              backgroundColor:
                timerStatus === 'running'
                  ? 'color-mix(in srgb, var(--wf-primary) 16%, transparent)'
                  : 'var(--wf-surface)',
              color: timerStatus === 'running' ? 'var(--wf-primary)' : 'var(--wf-muted)',
              border: `1px solid ${timerStatus === 'running' ? 'var(--wf-primary)' : 'var(--wf-border)'}`,
            }}
          >
            <Timer className="w-4 h-4" strokeWidth={1.5} />
          </button>
          {hasAnimatedBackground && (
            <button
              type="button"
              onClick={() =>
                updateSettings({ pauseThemeAnimation: !settings.pauseThemeAnimation })
              }
              aria-label={
                settings.pauseThemeAnimation
                  ? 'Tiếp tục hiệu ứng nền động'
                  : 'Tạm dừng hiệu ứng nền động'
              }
              title={
                settings.pauseThemeAnimation ? 'Chạy lại nền động' : 'Tạm dừng nền động'
              }
              className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition-[background-color,border-color] duration-150"
              style={{
                backgroundColor: settings.pauseThemeAnimation
                  ? 'color-mix(in srgb, var(--wf-primary) 16%, transparent)'
                  : 'var(--wf-surface)',
                color: settings.pauseThemeAnimation ? 'var(--wf-primary)' : 'var(--wf-muted)',
                border: `1px solid ${settings.pauseThemeAnimation ? 'var(--wf-primary)' : 'var(--wf-border)'}`,
              }}
            >
              {settings.pauseThemeAnimation ? (
                <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <Pause className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={toggleQuickDark}
            aria-label={effectiveDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            title={effectiveDark ? 'Giao diện sáng' : 'Giao diện tối'}
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition-[background-color,border-color] duration-150"
            style={{
              backgroundColor: 'var(--wf-surface)',
              color: 'var(--wf-muted)',
              border: '1px solid var(--wf-border)',
            }}
          >
            {effectiveDark ? (
              <Sun className="w-4 h-4" strokeWidth={1.5} />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header
        className="wf-sidebar-surface md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 border-b"
        style={{
          backgroundColor: 'var(--wf-sidebar)',
          borderColor: 'var(--wf-border)',
        }}
      >
        <div className="flex items-center gap-2">
          <WeekFlowMark />
          <span className="font-semibold text-[16px] leading-none">WeekFlow</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTimerWidgetOpen(!timerWidgetOpen);
              if (!timerWidgetOpen) setTimerExpanded(true);
            }}
            aria-label="Mở bộ bấm giờ tập trung"
            title="Bấm giờ tập trung"
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition-[background-color,border-color] duration-150"
            style={{
              backgroundColor:
                timerStatus === 'running'
                  ? 'color-mix(in srgb, var(--wf-primary) 16%, transparent)'
                  : 'var(--wf-surface)',
              color: timerStatus === 'running' ? 'var(--wf-primary)' : 'var(--wf-muted)',
              border: `1px solid ${timerStatus === 'running' ? 'var(--wf-primary)' : 'var(--wf-border)'}`,
            }}
          >
            <Timer className="w-4 h-4" strokeWidth={1.5} />
          </button>
          {hasAnimatedBackground && (
            <button
              type="button"
              onClick={() =>
                updateSettings({ pauseThemeAnimation: !settings.pauseThemeAnimation })
              }
              aria-label={
                settings.pauseThemeAnimation
                  ? 'Tiếp tục hiệu ứng nền động'
                  : 'Tạm dừng hiệu ứng nền động'
              }
              className="w-9 h-9 flex items-center justify-center rounded-lg border cursor-pointer"
              style={{
                backgroundColor: 'var(--wf-surface)',
                borderColor: settings.pauseThemeAnimation ? 'var(--wf-primary)' : 'var(--wf-border)',
                color: settings.pauseThemeAnimation ? 'var(--wf-primary)' : 'var(--wf-muted)',
              }}
            >
              {settings.pauseThemeAnimation ? (
                <Play className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <Pause className="w-4 h-4" strokeWidth={1.5} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={toggleQuickDark}
            aria-label="Đổi chế độ sáng tối"
            className="w-9 h-9 flex items-center justify-center rounded-lg border cursor-pointer"
            style={{
              backgroundColor: 'var(--wf-surface)',
              borderColor: 'var(--wf-border)',
              color: 'var(--wf-muted)',
            }}
          >
            {effectiveDark ? (
              <Sun className="w-4 h-4" strokeWidth={1.5} />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.5} />
            )}
          </button>
          <button
            type="button"
            onClick={() => setQuickAddModalOpen(true)}
            aria-label="Tạo mới"
            className="wf-btn-primary h-9 px-3 inline-flex items-center gap-1.5 text-xs"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            Tạo mới
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-24 md:pb-10 relative z-10">
        <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
          <BackupReminderBanner />
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t grid grid-cols-4 h-16"
        style={{
          backgroundColor: 'var(--wf-surface)',
          borderColor: 'var(--wf-border)',
        }}
        aria-label="Điều hướng di động"
      >
        {[
          { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
          { to: '/planner', label: 'Lịch tuần', icon: CalendarDays, end: false },
          { to: '/tasks', label: 'Công việc', icon: CheckSquare, end: false },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium"
              style={({ isActive }) => ({
                color: isActive ? 'var(--wf-primary)' : 'var(--wf-muted)',
              })}
            >
              <Icon className="w-4 h-4" strokeWidth={1.5} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer"
          style={{ color: mobileMenuOpen ? 'var(--wf-primary)' : 'var(--wf-muted)' }}
        >
          <Menu className="w-4 h-4" strokeWidth={1.5} />
          <span>Thêm</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 flex items-end"
          style={{ backgroundColor: 'rgba(15, 20, 18, 0.42)' }}
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl p-5 border-t space-y-1"
            style={{
              backgroundColor: 'var(--wf-surface)',
              borderColor: 'var(--wf-border)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3">
              <span className="font-medium text-base">Mục khác</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="w-8 h-8 flex items-center justify-center rounded-lg cursor-pointer"
                style={{ color: 'var(--wf-muted)' }}
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
            {NAV_ITEMS.slice(3).map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="flex items-center gap-3 px-3 h-11 rounded-lg text-sm font-medium"
                  style={({ isActive }) => ({
                    backgroundColor: isActive ? 'var(--wf-surface-muted)' : 'transparent',
                    color: isActive ? 'var(--wf-text)' : 'var(--wf-muted)',
                  })}
                >
                  <Icon className="w-4 h-4" strokeWidth={1.5} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      )}

      <QuickAddModal />
      <SmartInputDialog />
      <FocusTimerBar />
      <ToastBar />
    </div>
  );
}
