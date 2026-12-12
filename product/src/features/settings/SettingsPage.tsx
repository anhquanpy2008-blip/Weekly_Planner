import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlignLeft, Calendar, Cloud, Database, Palette, Sliders } from 'lucide-react';
import { ThemeStudioSection } from '@/features/themes/ThemeStudioSection';
import { GeneralSettingsSection } from '@/features/settings/GeneralSettingsSection';
import { HolidaysSection } from '@/features/settings/HolidaysSection';
import { BackupSection } from '@/features/settings/BackupSection';
import { AiSettingsSection } from '@/features/settings/AiSettingsSection';
import { CloudSyncSection } from '@/features/settings/CloudSyncSection';

type SettingsTab = 'theme' | 'sync' | 'ai' | 'general' | 'holidays' | 'backup';
const VALID_TABS: SettingsTab[] = ['theme', 'sync', 'ai', 'general', 'holidays', 'backup'];

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialParam = searchParams.get('tab') as SettingsTab | null;
  const [tab, setTab] = useState<SettingsTab>(
    initialParam && VALID_TABS.includes(initialParam) ? initialParam : 'theme',
  );

  useEffect(() => {
    const p = searchParams.get('tab') as SettingsTab | null;
    if (p && VALID_TABS.includes(p)) {
      setTab(p);
    }
  }, [searchParams]);

  const handleTabChange = (next: SettingsTab) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  return (
    <div className="space-y-6 wf-enter">
      <header>
        <h1 className="text-2xl sm:text-[28px] font-medium leading-[1.15] tracking-[-0.02em]">
          {tab === 'theme' ? 'Giao diện' : 'Cài đặt'}
        </h1>
        <p className="text-xs sm:text-[13px] mt-1.5" style={{ color: 'var(--wf-muted)' }}>
          Cá nhân hóa giao diện, khung giờ, ngày lễ và sao lưu dữ liệu cục bộ
        </p>
      </header>

      <div className="wf-segmented flex-wrap" role="tablist" aria-label="Danh mục cài đặt">
        {(
          [
            { id: 'theme', label: 'Giao diện', icon: Palette },
            { id: 'sync', label: 'Đồng bộ đám mây', icon: Cloud },
            { id: 'ai', label: 'AI & Smart Input', icon: AlignLeft },
            { id: 'general', label: 'Lịch & Khung giờ', icon: Sliders },
            { id: 'holidays', label: 'Ngày lễ & Âm lịch', icon: Calendar },
            { id: 'backup', label: 'Sao lưu & Dữ liệu', icon: Database },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(item.id)}
              className="wf-segmented-item text-xs sm:text-[13px] inline-flex items-center gap-1.5"
            >
              <Icon className="w-4 h-4" strokeWidth={1.5} />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'theme' && <ThemeStudioSection />}
      {tab === 'sync' && <CloudSyncSection />}
      {tab === 'ai' && <AiSettingsSection />}
      {tab === 'general' && <GeneralSettingsSection />}
      {tab === 'holidays' && <HolidaysSection />}
      {tab === 'backup' && <BackupSection />}
    </div>
  );
}
