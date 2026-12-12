import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { TasksPage } from '@/features/tasks/TasksPage';
import { NotesPage } from '@/features/notes/NotesPage';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { useAppStore } from '@/store/appStore';

describe('WeekFlow UI Integration Tests', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.getState().resetToDemo();
  });

  it('renders Dashboard with dynamically calculated KPIs (40% = 2/5 tasks)', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText('2 / 5 công việc')).toBeInTheDocument();
    expect(screen.getByText('Lịch trình hôm nay')).toBeInTheDocument();
    expect(screen.getByText('Công việc cần ưu tiên')).toBeInTheDocument();
  });

  it('renders Tasks page and allows toggling task completion', () => {
    render(
      <MemoryRouter initialEntries={['/tasks']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/tasks" element={<TasksPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getAllByText('Hoàn thành báo cáo dự án').length).toBeGreaterThan(0);
    const checkboxes = screen.getAllByRole('button', { name: /Hoàn thành báo cáo dự án|đã xong|chưa xong/i });
    expect(checkboxes.length).toBeGreaterThan(0);
    fireEvent.click(checkboxes[0]);

    const updated = useAppStore.getState().tasks.find((t) => t.id === 't1');
    expect(updated?.status).toBe('done');
  });

  it('renders Notes with safe Markdown preview (no script injection)', () => {
    useAppStore.getState().addNote({
      title: 'XSS Test',
      body: '<script>window.__xss = true</script>\n**An toàn**',
      pinned: true,
      tags: ['test'],
    });

    render(
      <MemoryRouter initialEntries={['/notes']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/notes" element={<NotesPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getAllByText('XSS Test')[0]);
    const previewBtn = screen.getByRole('button', { name: /Xem trước/i });
    fireEvent.click(previewBtn);

    expect(screen.getByText('An toàn')).toBeInTheDocument();
    expect((window as unknown as Record<string, unknown>).__xss).toBeUndefined();
  });

  it('renders Goals page and increments count goal', () => {
    render(
      <MemoryRouter initialEntries={['/goals']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/goals" element={<GoalsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Tập thể dục 3 buổi')).toBeInTheDocument();
    const incBtn = screen.getByRole('button', { name: /Cộng 1 buổi/i });
    fireEvent.click(incBtn);
    const g3 = useAppStore.getState().goals.find((g) => g.id === 'g3');
    expect(g3?.manualValue).toBe(2);
  });

  it('renders Settings / Giao diện and switches dark mode', () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Giao diện' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tối' }));
    expect(useAppStore.getState().settings.themeMode).toBe('dark');
  });
});
