import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { useAppStore } from '@/store/appStore';
import {
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  saveThemeMediaBlob,
  getThemeMediaBlob,
  deleteThemeMediaBlob,
  validateThemeMediaFile,
} from '@/store/themeMediaStore';
import { PRESET_THEMES, evaluateThemeContrast } from '@/styles/tokens';
import { validateBackupJson, exportAppDataJson } from '@/store/persistence';

describe('Custom Media Themes & Accessibility', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.getState().resetToDemo();
  });

  it('includes built-in static and animated sample themes that pass WCAG AA contrast', () => {
    const sampleStatic = PRESET_THEMES.find((t) => t.id === 'sample-mist-hills');
    const sampleAurora = PRESET_THEMES.find((t) => t.id === 'sample-aurora-night');
    const sampleZen = PRESET_THEMES.find((t) => t.id === 'sample-zen-ripples');

    expect(sampleStatic?.background?.kind).toBe('image');
    expect(sampleStatic?.background?.isAnimated).toBe(false);
    expect(sampleAurora?.background?.kind).toBe('preset');
    expect(sampleAurora?.background?.isAnimated).toBe(true);
    expect(sampleZen?.background?.kind).toBe('preset');
    expect(sampleZen?.background?.isAnimated).toBe(true);

    for (const theme of [sampleStatic!, sampleAurora!, sampleZen!]) {
      expect(evaluateThemeContrast(theme.tokens).passes).toBe(true);
    }
  });

  it('validates media formats properly and warns on heavy GIFs', () => {
    const mp4 = validateThemeMediaFile({ name: 'bg.mp4', type: 'video/mp4', size: 2_000_000 });
    expect(mp4.ok).toBe(true);
    expect(mp4.kind).toBe('video');
    expect(mp4.isAnimated).toBe(true);
    expect(mp4.warning).toBeUndefined();

    const webp = validateThemeMediaFile({ name: 'hero.webp', type: 'image/webp', size: 500_000 });
    expect(webp.ok).toBe(true);
    expect(webp.kind).toBe('image');

    const gif = validateThemeMediaFile({ name: 'loop.gif', type: 'image/gif', size: 1_500_000 });
    expect(gif.ok).toBe(true);
    expect(gif.isAnimated).toBe(true);
    expect(gif.warning).toMatch(/GIF/i);

    const tooBigImg = validateThemeMediaFile({
      name: 'huge.png',
      type: 'image/png',
      size: MAX_IMAGE_BYTES + 1,
    });
    expect(tooBigImg.ok).toBe(false);

    const tooBigVid = validateThemeMediaFile({
      name: 'huge.mp4',
      type: 'video/mp4',
      size: MAX_VIDEO_BYTES + 1,
    });
    expect(tooBigVid.ok).toBe(false);

    const bad = validateThemeMediaFile({ name: 'doc.pdf', type: 'application/pdf', size: 1000 });
    expect(bad.ok).toBe(false);
  });

  it('stores, reads, and cleans up media blobs via themeMediaStore', async () => {
    const blob = new Blob(['mock-media'], { type: 'image/webp' });
    const source = await saveThemeMediaBlob('test-media-1', blob);
    expect(source).toBe('idb:test-media-1');

    const fetched = await getThemeMediaBlob(source);
    expect(fetched).not.toBeNull();
    expect(fetched?.size).toBe(blob.size);

    await deleteThemeMediaBlob(source);
    const afterDelete = await getThemeMediaBlob(source);
    expect(afterDelete).toBeNull();
  });

  it('persists custom theme background metadata in backup JSON', () => {
    const base = PRESET_THEMES[0];
    useAppStore.getState().saveTheme({
      ...base,
      id: 'custom-bg-theme',
      name: 'My Photo Theme',
      builtin: false,
      background: {
        kind: 'image',
        source: '/themes/mist-hills.svg',
        mimeType: 'image/svg+xml',
        isAnimated: false,
        overlayOpacity: 0.55,
        blurPx: 4,
        surfaceOpacity: 0.88,
        position: 'center',
      },
    });

    const exported = exportAppDataJson(useAppStore.getState());
    const validated = validateBackupJson(exported);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      const saved = validated.data.themes.find((t) => t.id === 'custom-bg-theme');
      expect(saved?.background?.source).toBe('/themes/mist-hills.svg');
      expect(saved?.background?.blurPx).toBe(4);
    }
  });

  it('allows creating a custom theme, applying a sample animated theme, and toggling animation pause', () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    // Click "+ Tạo theme mới"
    fireEvent.click(screen.getByRole('button', { name: /Tạo theme mới/i }));

    // Pick animated sample backdrop chip "Ánh đêm Nền động"
    fireEvent.click(screen.getByRole('button', { name: /Ánh đêm\s+Nền động/i }));

    // Save the new custom theme
    fireEvent.click(screen.getByRole('button', { name: /^Lưu theme$/i }));

    const savedCustom = useAppStore.getState().themes.find((t) => !t.builtin);
    expect(savedCustom).toBeDefined();
    expect(savedCustom?.background?.source).toBe('aurora-night');

    // Global fullscreen backdrop should now be mounted and running
    const fullscreenBackdrop = screen.getByTestId('theme-backdrop-fullscreen');
    expect(fullscreenBackdrop).toHaveAttribute('data-animation-paused', 'false');

    // Click the accessible Pause button in the sidebar/header
    const pauseButtons = screen.getAllByRole('button', { name: /Tạm dừng hiệu ứng nền động/i });
    expect(pauseButtons.length).toBeGreaterThan(0);
    fireEvent.click(pauseButtons[0]);

    expect(useAppStore.getState().settings.pauseThemeAnimation).toBe(true);
    expect(screen.getByTestId('theme-backdrop-fullscreen')).toHaveAttribute(
      'data-animation-paused',
      'true',
    );
  });
});
