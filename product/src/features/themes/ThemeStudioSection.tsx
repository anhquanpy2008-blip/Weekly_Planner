import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type {
  Theme,
  ThemeBackground,
  ThemeBackgroundPosition,
  ThemeMode,
  ThemeTokens,
} from '@/domain/types';
import {
  evaluateThemeContrast,
  isBuiltinTheme,
  isValidHex,
  pickReadableOnColor,
  PRESET_THEMES,
} from '@/styles/tokens';
import { generateId } from '@/domain/dateUtils';
import {
  detectAnimatedImage,
  extractMediaPoster,
  formatBytes,
  isIndexedDbSource,
  saveThemeMediaBlob,
  THEME_MEDIA_ACCEPT,
  validateThemeMediaFile,
} from '@/store/themeMediaStore';
import { ThemeBackdrop, usePrefersReducedMotion } from '@/components/theme/ThemeBackdrop';
import { isSafeThemeBackgroundSource } from '@/store/persistence';

const SAMPLE_BACKGROUNDS: { id: string; label: string; badge: string; bg?: ThemeBackground }[] = [
  { id: 'none', label: 'Không dùng nền', badge: 'Mặc định' },
  {
    id: 'mist-hills',
    label: 'Đồi xanh',
    badge: 'Ảnh tĩnh',
    bg: {
      kind: 'image',
      source: '/themes/mist-hills.svg',
      mimeType: 'image/svg+xml',
      fileName: 'mist-hills.svg',
      isAnimated: false,
      alt: 'Hình nền đồi xanh',
      overlayOpacity: 0.48,
      blurPx: 0,
      surfaceOpacity: 0.9,
      position: 'bottom',
    },
  },
  {
    id: 'aurora-night',
    label: 'Ánh đêm',
    badge: 'Nền động',
    bg: {
      kind: 'preset',
      source: 'aurora-night',
      mimeType: 'image/svg+xml',
      isAnimated: true,
      alt: 'Hình nền ánh đêm chuyển động nhẹ',
      overlayOpacity: 0.42,
      blurPx: 0,
      surfaceOpacity: 0.86,
      position: 'center',
    },
  },
  {
    id: 'zen-ripples',
    label: 'Sóng nhẹ',
    badge: 'Nền động',
    bg: {
      kind: 'preset',
      source: 'zen-ripples',
      mimeType: 'image/svg+xml',
      isAnimated: true,
      alt: 'Hình nền sóng nhẹ chuyển động chậm',
      overlayOpacity: 0.45,
      blurPx: 0,
      surfaceOpacity: 0.9,
      position: 'center',
    },
  },
];

function cloneTheme(t: Theme): Theme {
  return {
    ...t,
    tokens: { ...t.tokens },
    background: t.background ? { ...t.background } : undefined,
  };
}

function isAnimatedBackground(bg?: ThemeBackground): boolean {
  return Boolean(
    bg &&
      bg.kind !== 'none' &&
      bg.source &&
      (bg.isAnimated || bg.kind === 'video' || bg.kind === 'preset'),
  );
}

function hasActiveBackground(bg?: ThemeBackground): boolean {
  return Boolean(bg && bg.kind !== 'none' && bg.source);
}

export function ThemeStudioSection() {
  const themes = useAppStore((s) => s.themes);
  const settings = useAppStore((s) => s.settings);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const setActiveThemeId = useAppStore((s) => s.setActiveThemeId);
  const saveTheme = useAppStore((s) => s.saveTheme);
  const deleteTheme = useAppStore((s) => s.deleteTheme);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setPreviewTheme = useAppStore((s) => s.setPreviewTheme);
  const showToast = useAppStore((s) => s.showToast);

  const prefersReducedMotion = usePrefersReducedMotion();

  const activeModeForPick: 'light' | 'dark' =
    settings.themeMode === 'dark' ? 'dark' : 'light';
  const currentActiveId =
    activeModeForPick === 'dark' ? settings.darkThemeId : settings.lightThemeId;

  const initialTheme =
    themes.find((t) => t.id === currentActiveId) ?? themes[0] ?? PRESET_THEMES[0];

  const [draft, setDraft] = useState<Theme>(() => cloneTheme(initialTheme));
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [importError, setImportError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [mediaWarning, setMediaWarning] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [hoveredThemeId, setHoveredThemeId] = useState<string | null>(null);
  const [showFormatGuide, setShowFormatGuide] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const contrast = useMemo(() => evaluateThemeContrast(draft.tokens), [draft.tokens]);
  const draftHasBg = hasActiveBackground(draft.background);
  const draftIsAnimated = isAnimatedBackground(draft.background);

  // Reflect unsaved edits directly on the live page; revert cleanly when leaving Theme Studio
  useEffect(() => {
    setPreviewTheme(hasUnsavedEdits ? draft : null);
  }, [draft, hasUnsavedEdits, setPreviewTheme]);

  useEffect(() => {
    return () => {
      setPreviewTheme(null);
    };
  }, [setPreviewTheme]);

  const handleSelectPreset = (theme: Theme) => {
    setDraft(cloneTheme(theme));
    setHasUnsavedEdits(false);
    setMediaError('');
    setMediaWarning('');
    setActiveThemeId(theme.mode, theme.id);
    if (settings.themeMode !== 'system' && settings.themeMode !== theme.mode) {
      setThemeMode(theme.mode);
    }
  };

  const handleCreateNewTheme = () => {
    const baseMode = activeModeForPick;
    const basePreset = baseMode === 'dark' ? PRESET_THEMES[4] : PRESET_THEMES[0];
    const customCount = themes.filter((t) => !isBuiltinTheme(t)).length + 1;
    const fresh: Theme = {
      id: generateId('theme'),
      name: `Theme của tôi #${customCount}`,
      mode: baseMode,
      builtin: false,
      tokens: { ...basePreset.tokens },
    };
    setDraft(fresh);
    setHasUnsavedEdits(true);
    setMediaError('');
    setMediaWarning('');
    window.setTimeout(() => nameInputRef.current?.focus(), 20);
    showToast('Đã tạo bản nháp theme mới. Chỉnh nền/màu rồi bấm Lưu theme để áp dụng.', {
      type: 'info',
    });
  };

  const updateToken = (key: keyof ThemeTokens, value: string) => {
    setHasUnsavedEdits(true);
    setDraft((prev) => {
      const nextTokens = { ...prev.tokens, [key]: value };
      if (key === 'primary' && isValidHex(value)) {
        nextTokens.onPrimary = pickReadableOnColor(value);
        nextTokens.focus = value;
      }
      return { ...prev, tokens: nextTokens };
    });
  };

  const updateBackground = (patch: Partial<ThemeBackground>) => {
    setHasUnsavedEdits(true);
    setDraft((prev) => {
      if (!prev.background) return prev;
      return {
        ...prev,
        background: { ...prev.background, ...patch },
      };
    });
  };

  const handleClearBackground = () => {
    setMediaError('');
    setMediaWarning('');
    setHasUnsavedEdits(true);
    setDraft((prev) => ({ ...prev, background: undefined }));
  };

  const handleApplySampleBackground = (sampleId: string) => {
    setMediaError('');
    setMediaWarning('');
    setHasUnsavedEdits(true);
    const found = SAMPLE_BACKGROUNDS.find((s) => s.id === sampleId);
    if (!found || !found.bg) {
      setDraft((prev) => ({ ...prev, background: undefined }));
      return;
    }
    setDraft((prev) => ({
      ...prev,
      background: { ...found.bg! },
    }));
  };

  const handleMediaFile = async (file: File) => {
    setMediaError('');
    setMediaWarning('');

    const validation = validateThemeMediaFile(file);
    if (!validation.ok || !validation.kind || !validation.mimeType) {
      setMediaError(validation.error ?? 'Tệp không hợp lệ.');
      return;
    }

    if (validation.warning) {
      setMediaWarning(validation.warning);
    }

    setUploadingMedia(true);
    try {
      const isAnimated =
        validation.kind === 'video'
          ? true
          : validation.isAnimated || (await detectAnimatedImage(file, validation.mimeType));

      const posterUrl = isAnimated ? await extractMediaPoster(file, validation.kind) : undefined;

      const mediaId = generateId('bg');
      const source = await saveThemeMediaBlob(mediaId, file);

      const defaultOverlay = draft.mode === 'dark' ? 0.58 : 0.62;
      const nextBg: ThemeBackground = {
        kind: validation.kind,
        source,
        mimeType: validation.mimeType,
        fileName: file.name,
        fileSize: file.size,
        isAnimated,
        posterUrl,
        alt: `Hình nền tùy chỉnh ${file.name}`,
        overlayOpacity: draft.background?.overlayOpacity ?? defaultOverlay,
        blurPx: draft.background?.blurPx ?? 0,
        surfaceOpacity: draft.background?.surfaceOpacity ?? 0.9,
        position: draft.background?.position ?? 'center',
      };

      setHasUnsavedEdits(true);
      setDraft((prev) => ({
        ...prev,
        background: nextBg,
      }));
      showToast(`Đã tải "${file.name}". Bấm Lưu theme để lưu lại.`, {
        type: 'success',
      });
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Không thể xử lý tệp hình nền.');
    } finally {
      setUploadingMedia(false);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const handleAutoFixContrast = () => {
    setHasUnsavedEdits(true);
    setDraft((prev) => {
      const bg = isValidHex(prev.tokens.background) ? prev.tokens.background : '#F4F7F3';
      const surface = isValidHex(prev.tokens.surface) ? prev.tokens.surface : '#FFFFFF';
      const primary = isValidHex(prev.tokens.primary) ? prev.tokens.primary : '#386B52';
      const textColor = pickReadableOnColor(surface);
      const onPrimary = pickReadableOnColor(primary);
      const mutedColor = textColor === '#FFFFFF' ? '#B0C0D0' : '#52655B';
      return {
        ...prev,
        tokens: {
          ...prev.tokens,
          background: bg,
          surface,
          primary,
          focus: primary,
          text: textColor,
          onPrimary,
          muted: mutedColor,
        },
      };
    });
  };

  const handleSaveDraft = () => {
    if (!contrast.passes) {
      showToast('Màu chữ đang hơi khó đọc, vui lòng chỉnh lại trước khi lưu.', {
        type: 'warning',
      });
      return;
    }
    const isEditingBuiltin = isBuiltinTheme(draft);
    const savedTheme: Theme = isEditingBuiltin
      ? {
          id: generateId('theme'),
          name: `${draft.name} (Tùy chỉnh)`,
          mode: draft.mode,
          builtin: false,
          tokens: { ...draft.tokens },
          background: draft.background ? { ...draft.background } : undefined,
        }
      : {
          ...draft,
          name: draft.name.trim() || 'Theme tùy chỉnh',
          builtin: false,
          tokens: { ...draft.tokens },
          background: draft.background ? { ...draft.background } : undefined,
        };

    saveTheme(savedTheme);
    setActiveThemeId(savedTheme.mode, savedTheme.id);
    if (settings.themeMode !== 'system' && settings.themeMode !== savedTheme.mode) {
      setThemeMode(savedTheme.mode);
    }
    setDraft(cloneTheme(savedTheme));
    setHasUnsavedEdits(false);
    showToast(`Đã lưu và áp dụng theme "${savedTheme.name}"`, { canUndo: true, type: 'success' });
  };

  const handleDuplicate = () => {
    const copy: Theme = {
      id: generateId('theme'),
      name: `${draft.name} (Bản sao)`,
      mode: draft.mode,
      builtin: false,
      tokens: { ...draft.tokens },
      background: draft.background ? { ...draft.background } : undefined,
    };
    saveTheme(copy);
    setActiveThemeId(copy.mode, copy.id);
    setDraft(cloneTheme(copy));
    setHasUnsavedEdits(false);
    showToast(`Đã nhân bản thành "${copy.name}"`, { type: 'success' });
  };

  const handleReset = () => {
    const original = themes.find((t) => t.id === draft.id) ?? PRESET_THEMES[0];
    setDraft(cloneTheme(original));
    setHasUnsavedEdits(false);
    setMediaError('');
    setMediaWarning('');
  };

  const handleExportTheme = () => {
    const exportBg =
      draft.background && !isIndexedDbSource(draft.background.source)
        ? draft.background
        : undefined;
    const payload = JSON.stringify(
      {
        schemaVersion: 1,
        theme: {
          name: draft.name,
          mode: draft.mode,
          tokens: draft.tokens,
          ...(exportBg ? { background: exportBg } : {}),
        },
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `weekflow-theme-${draft.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      draft.background && isIndexedDbSource(draft.background.source)
        ? 'Đã xuất file JSON (tệp ảnh/video tải lên chỉ lưu cục bộ trên thiết bị)'
        : 'Đã xuất file theme JSON',
      { type: 'success' },
    );
  };

  const handleImportThemeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const t = parsed?.theme ?? parsed;
      if (!t || typeof t.name !== 'string' || (t.mode !== 'light' && t.mode !== 'dark') || !t.tokens) {
        throw new Error('Cấu trúc file theme không hợp lệ.');
      }
      const baseTokens = t.mode === 'dark' ? PRESET_THEMES[4].tokens : PRESET_THEMES[0].tokens;
      const mergedTokens: ThemeTokens = { ...baseTokens };
      for (const [k, v] of Object.entries(t.tokens)) {
        if (k in mergedTokens && typeof v === 'string' && isValidHex(v)) {
          mergedTokens[k as keyof ThemeTokens] = v;
        }
      }
      const check = evaluateThemeContrast(mergedTokens);
      if (!check.passes) {
        throw new Error(`Theme nhập vào có độ tương phản thấp: ${check.issues[0]}`);
      }
      const importedBgKind: 'preset' | 'image' =
        t.background?.kind === 'preset' ? 'preset' : 'image';
      const importedBgSource =
        typeof t.background?.source === 'string' ? t.background.source : '';
      const hasSafeImportedBg =
        Boolean(t.background) &&
        !isIndexedDbSource(importedBgSource) &&
        isSafeThemeBackgroundSource(importedBgKind, importedBgSource);

      const imported: Theme = {
        id: generateId('theme'),
        name: t.name.trim() || 'Theme đã nhập',
        mode: t.mode,
        builtin: false,
        tokens: mergedTokens,
        background: hasSafeImportedBg
          ? {
              kind: importedBgKind,
              source: importedBgSource,
              isAnimated: Boolean(t.background.isAnimated),
              overlayOpacity:
                typeof t.background.overlayOpacity === 'number'
                  ? Math.min(0.95, Math.max(0.2, t.background.overlayOpacity))
                  : 0.6,
              blurPx:
                typeof t.background.blurPx === 'number'
                  ? Math.min(24, Math.max(0, t.background.blurPx))
                  : 0,
              surfaceOpacity:
                typeof t.background.surfaceOpacity === 'number'
                  ? Math.min(1, Math.max(0.65, t.background.surfaceOpacity))
                  : 0.9,
            }
          : undefined,
      };
      saveTheme(imported);
      setActiveThemeId(imported.mode, imported.id);
      setDraft(cloneTheme(imported));
      setHasUnsavedEdits(false);
      showToast(`Đã nhập theme "${imported.name}"`, { type: 'success' });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Không thể đọc file theme JSON.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Card: Mode Switcher + Theme Collection Grid */}
      <section className="wf-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-medium">Chủ đề ({themes.length})</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
              Chọn mẫu có sẵn hoặc tạo chủ đề riêng. Di chuột lên mẫu động để xem thử.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="wf-segmented">
              {(
                [
                  { id: 'light', label: 'Sáng' },
                  { id: 'dark', label: 'Tối' },
                  { id: 'system', label: 'Hệ thống' },
                ] as { id: ThemeMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-selected={settings.themeMode === m.id}
                  onClick={() => {
                    setHasUnsavedEdits(false);
                    setThemeMode(m.id);
                  }}
                  className="wf-segmented-item text-xs sm:text-sm"
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCreateNewTheme}
              className="wf-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Tạo theme mới
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {themes.map((t) => {
            const isSelected = draft.id === t.id;
            const tHasBg = hasActiveBackground(t.background);
            const tIsAnim = isAnimatedBackground(t.background);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectPreset(t)}
                onMouseEnter={() => setHoveredThemeId(t.id)}
                onMouseLeave={() => setHoveredThemeId((prev) => (prev === t.id ? null : prev))}
                className="rounded-xl border text-left cursor-pointer transition-colors overflow-hidden flex flex-col"
                style={{
                  backgroundColor: isSelected ? 'var(--wf-surface-muted)' : 'var(--wf-surface)',
                  borderColor: isSelected ? 'var(--wf-primary)' : 'var(--wf-border)',
                }}
              >
                <div
                  className="relative w-full h-14 overflow-hidden border-b"
                  style={{
                    backgroundColor: t.tokens.background,
                    borderColor: 'var(--wf-border)',
                  }}
                >
                  {tHasBg ? (
                    <ThemeBackdrop
                      background={t.background}
                      variant="contained"
                      scrimColor={t.tokens.background}
                      paused={tIsAnim && hoveredThemeId !== t.id}
                      isThumbnail
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center gap-1.5 px-3">
                      <span
                        className="h-5 flex-1 rounded-md border"
                        style={{
                          backgroundColor: t.tokens.sidebar,
                          borderColor: t.tokens.border,
                        }}
                      />
                      <span
                        className="h-5 flex-[2] rounded-md border"
                        style={{
                          backgroundColor: t.tokens.surface,
                          borderColor: t.tokens.border,
                        }}
                      />
                    </div>
                  )}
                  {tHasBg && (
                    <span
                      className="absolute top-1.5 right-1.5 text-[9px] font-medium px-1.5 py-0.5 rounded-full backdrop-blur-sm"
                      style={{
                        backgroundColor: 'rgba(0,0,0,0.52)',
                        color: '#FFFFFF',
                      }}
                    >
                      {tIsAnim ? 'Động' : 'Ảnh'}
                    </span>
                  )}
                </div>

                <div className="p-2.5 flex-1 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-medium truncate">{t.name}</span>
                    {!isBuiltinTheme(t) && (
                      <span
                        className="text-[10px] wf-mono px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          backgroundColor: 'var(--wf-surface-muted)',
                          color: 'var(--wf-muted)',
                        }}
                      >
                        Riêng
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-2">
                    {[t.tokens.background, t.tokens.surface, t.tokens.primary, t.tokens.text].map(
                      (c, idx) => (
                        <span
                          key={idx}
                          className="w-3.5 h-3.5 rounded-full border"
                          style={{ backgroundColor: c, borderColor: 'var(--wf-border)' }}
                        />
                      ),
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom Balanced 2-Column Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Background Media & Motion Controls */}
        <section className="wf-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-medium inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" style={{ color: 'var(--wf-primary)' }} />
                Hình nền &amp; Ảnh động
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                Thay đổi sẽ áp dụng thử trực tiếp lên giao diện để bạn cân chỉnh dễ dàng
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFormatGuide((v) => !v)}
              className="text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
              style={{ color: 'var(--wf-muted)' }}
            >
              <Info className="w-3.5 h-3.5" />
              Mẹo định dạng
              {showFormatGuide ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showFormatGuide && (
            <div
              className="p-3 rounded-lg border text-xs space-y-1.5"
              style={{
                backgroundColor: 'var(--wf-surface-muted)',
                borderColor: 'var(--wf-border)',
                color: 'var(--wf-muted)',
              }}
            >
              <div className="font-semibold" style={{ color: 'var(--wf-text)' }}>
                Cân bằng tốc độ tải trang &amp; sự tập trung:
              </div>
              <ul className="space-y-1 list-disc pl-4">
                <li>
                  <strong style={{ color: 'var(--wf-text)' }}>MP4 / WebM:</strong> Nhẹ hơn GIF 80–90%, mượt 60fps, tự tạm dừng khi ẩn tab.
                </li>
                <li>
                  <strong style={{ color: 'var(--wf-text)' }}>WebP / AVIF / SVG:</strong> Nhẹ, sắc nét, hỗ trợ nền trong suốt không viền răng cưa.
                </li>
                <li>
                  <strong style={{ color: 'var(--wf-text)' }}>Hạn chế GIF:</strong> Nặng và chỉ 256 màu — ưu tiên MP4/WebM hoặc Animated WebP.
                </li>
                <li>
                  <strong style={{ color: 'var(--wf-text)' }}>Giữ tập trung:</strong> Điều chỉnh <em>Độ phủ dịu mắt</em> và <em>Độ mờ nền</em> để chữ luôn dễ đọc.
                </li>
              </ul>
            </div>
          )}

          {/* Quick Sample Backdrops */}
          <div className="space-y-2">
            <div className="text-xs font-medium" style={{ color: 'var(--wf-muted)' }}>
              Mẫu nền có sẵn
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_BACKGROUNDS.map((sample) => {
                const isCurrent =
                  (sample.id === 'none' && !draftHasBg) ||
                  (sample.bg &&
                    draft.background?.kind === sample.bg.kind &&
                    draft.background?.source === sample.bg.source);
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleApplySampleBackground(sample.id)}
                    className="px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between gap-1.5 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isCurrent ? 'var(--wf-surface-muted)' : 'var(--wf-surface)',
                      borderColor: isCurrent ? 'var(--wf-primary)' : 'var(--wf-border)',
                    }}
                  >
                    <span className="truncate font-medium">{sample.label}</span>
                    <span className="text-[11px] shrink-0" style={{ color: 'var(--wf-muted)' }}>
                      {sample.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Drag & Drop / Click File Uploader */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleMediaFile(file);
            }}
            className="rounded-xl border border-dashed p-4 text-center space-y-2 transition-colors"
            style={{
              borderColor: dragActive ? 'var(--wf-primary)' : 'var(--wf-border)',
              backgroundColor: dragActive
                ? 'color-mix(in srgb, var(--wf-primary) 8%, var(--wf-surface))'
                : 'var(--wf-surface-muted)',
            }}
          >
            <div className="flex items-center justify-center gap-2" style={{ color: 'var(--wf-muted)' }}>
              <ImageIcon className="w-4 h-4" />
              <Film className="w-4 h-4" />
            </div>
            <div className="text-xs font-medium">
              {uploadingMedia
                ? 'Đang tối ưu & tạo ảnh tĩnh dự phòng...'
                : 'Kéo thả hoặc chọn ảnh tĩnh / ảnh động / video nền'}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--wf-muted)' }}>
              Khuyên dùng: MP4, WebM (≤15MB) · AVIF, WebP, SVG, PNG, JPG (≤8MB)
            </div>
            <button
              type="button"
              disabled={uploadingMedia}
              onClick={() => mediaInputRef.current?.click()}
              className="wf-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Tải ảnh / video lên
            </button>
            <input
              ref={mediaInputRef}
              type="file"
              aria-label="Tải tệp hình nền hoặc video nền"
              accept={THEME_MEDIA_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleMediaFile(file);
              }}
            />
          </div>

          {mediaError && (
            <div
              className="p-2.5 rounded-lg border text-xs flex items-start gap-2"
              style={{
                borderColor: 'var(--wf-danger)',
                color: 'var(--wf-danger)',
                backgroundColor: 'color-mix(in srgb, var(--wf-danger) 8%, var(--wf-surface))',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{mediaError}</span>
            </div>
          )}

          {mediaWarning && (
            <div
              className="p-2.5 rounded-lg border text-xs flex items-start gap-2"
              style={{
                borderColor: 'var(--wf-warning)',
                color: 'var(--wf-warning)',
                backgroundColor: 'color-mix(in srgb, var(--wf-warning) 10%, var(--wf-surface))',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{mediaWarning}</span>
            </div>
          )}

          {/* Active Background Controls */}
          {draftHasBg && draft.background && (
            <div
              className="p-3.5 rounded-xl border space-y-3"
              style={{
                backgroundColor: 'var(--wf-surface)',
                borderColor: 'var(--wf-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">
                    {draft.background.fileName ||
                      (draft.background.source === 'aurora-night'
                        ? 'Ánh đêm'
                        : draft.background.source === 'zen-ripples'
                          ? 'Sóng nhẹ'
                          : 'Hình nền đang chọn')}
                  </div>
                  <div className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--wf-muted)' }}>
                    <span>{draftIsAnimated ? 'Ảnh/Video động' : 'Ảnh tĩnh'}</span>
                    {draft.background.fileSize ? (
                      <>
                        <span>·</span>
                        <span className="wf-mono">{formatBytes(draft.background.fileSize)}</span>
                      </>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearBackground}
                  aria-label="Gỡ hình nền"
                  className="wf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Gỡ nền
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="wf-bg-overlay" style={{ color: 'var(--wf-muted)' }}>
                    Độ tối lớp phủ
                  </label>
                  <span className="wf-mono font-medium">
                    {Math.round(draft.background.overlayOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="wf-bg-overlay"
                  type="range"
                  min={25}
                  max={90}
                  step={1}
                  value={Math.round(draft.background.overlayOpacity * 100)}
                  onChange={(e) =>
                    updateBackground({ overlayOpacity: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-[var(--wf-primary)] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="wf-bg-blur" style={{ color: 'var(--wf-muted)' }}>
                    Độ mờ nền
                  </label>
                  <span className="wf-mono font-medium">{draft.background.blurPx}px</span>
                </div>
                <input
                  id="wf-bg-blur"
                  type="range"
                  min={0}
                  max={16}
                  step={1}
                  value={draft.background.blurPx}
                  onChange={(e) => updateBackground({ blurPx: Number(e.target.value) })}
                  className="w-full accent-[var(--wf-primary)] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="wf-bg-surface-alpha" style={{ color: 'var(--wf-muted)' }}>
                    Độ đục thẻ
                  </label>
                  <span className="wf-mono font-medium">
                    {Math.round(draft.background.surfaceOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="wf-bg-surface-alpha"
                  type="range"
                  min={72}
                  max={100}
                  step={1}
                  value={Math.round(draft.background.surfaceOpacity * 100)}
                  onChange={(e) =>
                    updateBackground({ surfaceOpacity: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-[var(--wf-primary)] cursor-pointer"
                />
              </div>

              {draft.background.kind !== 'preset' && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs" style={{ color: 'var(--wf-muted)' }}>
                    Canh vị trí nền
                  </span>
                  <div className="wf-segmented">
                    {(
                      [
                        { id: 'top', label: 'Trên' },
                        { id: 'center', label: 'Giữa' },
                        { id: 'bottom', label: 'Dưới' },
                      ] as { id: ThemeBackgroundPosition; label: string }[]
                    ).map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        aria-selected={(draft.background?.position ?? 'center') === pos.id}
                        onClick={() => updateBackground({ position: pos.id })}
                        className="wf-segmented-item text-xs px-2.5 py-0.5"
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {draftIsAnimated && (
                <div
                  className="pt-2.5 border-t space-y-1.5"
                  style={{ borderColor: 'var(--wf-border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs" style={{ color: 'var(--wf-muted)' }}>
                      Tạm dừng chuyển động toàn trang
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({ pauseThemeAnimation: !settings.pauseThemeAnimation })
                      }
                      className="wf-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                    >
                      {settings.pauseThemeAnimation ? (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          Đang tạm dừng
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Tạm dừng
                        </>
                      )}
                    </button>
                  </div>
                  {prefersReducedMotion && (
                    <p className="text-[11px]" style={{ color: 'var(--wf-warning)' }}>
                      Thiết bị đang bật chế độ giảm chuyển động — nền động sẽ hiển thị tĩnh.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: Color Tokens, Contrast & Save Actions */}
        <section className="wf-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-medium">Tùy chỉnh màu</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--wf-muted)' }}>
                {hasUnsavedEdits
                  ? 'Đang có thay đổi chưa lưu · Bấm Lưu theme để giữ lại'
                  : 'Điều chỉnh màu sắc theo ý thích của bạn'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleAutoFixContrast}
              className="text-xs inline-flex items-center gap-1 font-medium cursor-pointer shrink-0"
              style={{ color: 'var(--wf-primary)' }}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Tự cân chỉnh màu
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                Tên theme
              </label>
              <input
                ref={nameInputRef}
                type="text"
                className="wf-input py-1.5 text-sm"
                value={draft.name}
                onChange={(e) => {
                  setHasUnsavedEdits(true);
                  setDraft((prev) => ({ ...prev, name: e.target.value }));
                }}
              />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--wf-muted)' }}>
                Nền sáng/tối
              </label>
              <select
                className="wf-input py-1.5 text-sm"
                value={draft.mode}
                onChange={(e) => {
                  setHasUnsavedEdits(true);
                  setDraft((prev) => ({ ...prev, mode: e.target.value as 'light' | 'dark' }));
                }}
              >
                <option value="light">Sáng</option>
                <option value="dark">Tối</option>
              </select>
            </div>
          </div>

          {/* 2-column balanced color picker grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                { key: 'background', label: 'Nền' },
                { key: 'surface', label: 'Thẻ' },
                { key: 'primary', label: 'Màu chính' },
                { key: 'text', label: 'Chữ' },
                { key: 'sidebar', label: 'Thanh bên' },
                { key: 'border', label: 'Viền' },
              ] as { key: keyof ThemeTokens; label: string }[]
            ).map((field) => (
              <div
                key={field.key}
                className="p-2.5 rounded-lg border flex items-center gap-2.5"
                style={{
                  backgroundColor: 'var(--wf-surface-muted)',
                  borderColor: 'var(--wf-border)',
                }}
              >
                <input
                  type="color"
                  aria-label={`Chọn màu ${field.label}`}
                  value={isValidHex(draft.tokens[field.key]) ? draft.tokens[field.key] : '#000000'}
                  onChange={(e) => updateToken(field.key, e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded-lg border cursor-pointer bg-transparent shrink-0"
                  style={{ borderColor: 'var(--wf-border)' }}
                />
                <div className="min-w-0 flex-1">
                  <label className="block text-[11px] mb-0.5" style={{ color: 'var(--wf-muted)' }}>
                    {field.label}
                  </label>
                  <input
                    type="text"
                    className="wf-input py-1 px-2 text-xs font-mono"
                    value={draft.tokens[field.key]}
                    onChange={(e) => updateToken(field.key, e.target.value.toUpperCase())}
                    maxLength={7}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Show readable warning only when colors are hard to read */}
          {!contrast.passes && (
            <div
              className="p-3 rounded-lg border text-xs space-y-1"
              style={{
                backgroundColor: 'var(--wf-surface-muted)',
                borderColor: 'var(--wf-danger)',
                color: 'var(--wf-danger)',
              }}
            >
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Màu chữ và nền đang hơi khó đọc, hãy chỉnh lại hoặc bấm Tự cân chỉnh màu:</span>
              </div>
              <ul className="pl-5 list-disc space-y-0.5">
                {contrast.issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleReset}
              className="wf-btn-secondary py-2 text-xs inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Đặt lại
            </button>
            <button
              type="button"
              disabled={!contrast.passes}
              onClick={handleSaveDraft}
              className="wf-btn-primary py-2 text-xs"
            >
              Lưu theme
            </button>
          </div>

          {/* Secondary Tools */}
          <div
            className="flex flex-wrap items-center gap-2 pt-3 border-t"
            style={{ borderColor: 'var(--wf-border)' }}
          >
            <button
              type="button"
              onClick={handleDuplicate}
              className="wf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              Nhân bản
            </button>
            <button
              type="button"
              onClick={handleExportTheme}
              className="wf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất JSON
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="wf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              Nhập JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportThemeFile(e)}
            />
            {!isBuiltinTheme(draft) && (
              <button
                type="button"
                onClick={() => {
                  deleteTheme(draft.id);
                  setDraft(cloneTheme(PRESET_THEMES[0]));
                  setHasUnsavedEdits(false);
                  showToast('Đã xóa theme tùy chỉnh');
                }}
                className="wf-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1 ml-auto"
                style={{ color: 'var(--wf-danger)', borderColor: 'var(--wf-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa
              </button>
            )}
          </div>

          {importError && (
            <p className="text-xs font-medium" style={{ color: 'var(--wf-danger)' }}>
              {importError}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
