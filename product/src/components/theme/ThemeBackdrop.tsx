import { useEffect, useRef, useState } from 'react';
import type { ThemeBackground } from '@/domain/types';
import { isIndexedDbSource, resolveThemeMediaUrl } from '@/store/themeMediaStore';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

interface ThemeBackdropProps {
  background?: ThemeBackground;
  /** 'fullscreen' mounts behind the whole app; 'contained' fills a relative preview container */
  variant?: 'fullscreen' | 'contained';
  /** Scrim tint color (defaults to active CSS --wf-bg) */
  scrimColor?: string;
  /** User-controlled pause state (for accessibility: loops > 5s) */
  paused?: boolean;
  /** Optional className for extra styling */
  className?: string;
  /** When true (e.g. grid thumbnails), uses lazy loading and descriptive alt */
  isThumbnail?: boolean;
}

function positionToObjectClass(pos?: ThemeBackground['position']): string {
  if (pos === 'top') return 'object-top';
  if (pos === 'bottom') return 'object-bottom';
  return 'object-center';
}

/**
 * Built-in lightweight animated vector/CSS presets:
 * - Zero external network dependencies, crisp at any DPR
 * - Ultra-slow seamless loops (18-24s, < 0.06Hz — never flashing)
 * - Cleanly freezes in place via `animation-play-state: paused` on Pause or prefers-reduced-motion
 */
function PresetAnimatedBackdrop({
  presetKey,
  effectivePaused,
}: {
  presetKey: string;
  effectivePaused: boolean;
}) {
  const playState = effectivePaused ? 'paused' : 'running';

  if (presetKey === 'aurora-night') {
    return (
      <div
        className="w-full h-full relative overflow-hidden"
        style={{
          background:
            'radial-gradient(120% 90% at 15% 10%, #102533 0%, #0B121A 58%, #070B11 100%)',
        }}
        aria-hidden="true"
      >
        <div
          className="wf-aurora-ribbon wf-aurora-ribbon-1"
          style={{ animationPlayState: playState }}
        />
        <div
          className="wf-aurora-ribbon wf-aurora-ribbon-2"
          style={{ animationPlayState: playState }}
        />
        <div
          className="wf-aurora-ribbon wf-aurora-ribbon-3"
          style={{ animationPlayState: playState }}
        />
        <svg
          className="absolute inset-0 w-full h-full opacity-55"
          viewBox="0 0 1200 700"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <g fill="#D8ECFF">
            <circle cx="140" cy="110" r="1.4" opacity="0.6" />
            <circle cx="310" cy="75" r="1.1" opacity="0.45" />
            <circle cx="520" cy="130" r="1.5" opacity="0.55" />
            <circle cx="740" cy="88" r="1.2" opacity="0.5" />
            <circle cx="960" cy="140" r="1.6" opacity="0.65" />
            <circle cx="1090" cy="72" r="1.1" opacity="0.45" />
            <circle cx="240" cy="240" r="1.0" opacity="0.35" />
            <circle cx="880" cy="230" r="1.3" opacity="0.4" />
            <circle cx="630" cy="210" r="1.0" opacity="0.3" />
          </g>
        </svg>
      </div>
    );
  }

  // Default preset: 'zen-ripples' (Warm calm light-drift & subtle concentric ripples)
  return (
    <div
      className="w-full h-full relative overflow-hidden"
      style={{
        background:
          'linear-gradient(150deg, #F8F4EC 0%, #EFE8DC 52%, #E8DFD0 100%)',
      }}
      aria-hidden="true"
    >
      <div
        className="wf-zen-orb wf-zen-orb-1"
        style={{ animationPlayState: playState }}
      />
      <div
        className="wf-zen-orb wf-zen-orb-2"
        style={{ animationPlayState: playState }}
      />
      <svg
        className="absolute inset-0 w-full h-full opacity-45"
        viewBox="0 0 1200 700"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <g
          fill="none"
          stroke="#9E7E5F"
          strokeWidth="1.2"
          className="wf-zen-ring"
          style={{ animationPlayState: playState }}
        >
          <circle cx="920" cy="480" r="120" opacity="0.32" />
          <circle cx="920" cy="480" r="220" opacity="0.22" />
          <circle cx="920" cy="480" r="330" opacity="0.14" />
          <circle cx="260" cy="210" r="140" opacity="0.18" />
          <circle cx="260" cy="210" r="250" opacity="0.1" />
        </g>
      </svg>
    </div>
  );
}

export function ThemeBackdrop({
  background,
  variant = 'fullscreen',
  scrimColor = 'var(--wf-bg)',
  paused = false,
  className = '',
  isThumbnail = false,
}: ThemeBackdropProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const directSource =
    background &&
    background.kind !== 'none' &&
    background.kind !== 'preset' &&
    background.source &&
    !isIndexedDbSource(background.source)
      ? background.source
      : null;
  const [idbUrl, setIdbUrl] = useState<string | null>(null);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const resolvedUrl = directSource ?? idbUrl;
  const effectivePaused = paused || prefersReducedMotion || tabHidden;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    let active = true;
    if (
      !background ||
      background.kind === 'none' ||
      background.kind === 'preset' ||
      !background.source ||
      !isIndexedDbSource(background.source)
    ) {
      setIdbUrl(null);
      return;
    }
    void resolveThemeMediaUrl(background.source).then((url) => {
      if (active) setIdbUrl(url);
    });
    return () => {
      active = false;
    };
  }, [background?.kind, background?.source]);

  // Programmatically control <video> playback for Pause, prefers-reduced-motion, and hidden tabs
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (effectivePaused) {
      vid.pause();
    } else {
      const promise = vid.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Ignore autoplay restriction errors in headless/test browsers
        });
      }
    }
  }, [effectivePaused, resolvedUrl]);

  if (!background || background.kind === 'none' || !background.source) {
    return null;
  }

  const posClass = positionToObjectClass(background.position);
  const blurPx = Math.max(0, Math.min(24, background.blurPx ?? 0));
  const overlayOpacity = Math.max(0.2, Math.min(0.95, background.overlayOpacity ?? 0.65));

  // Scale slightly when blurred so transparent edges never bleed around the frame
  const mediaStyle: React.CSSProperties =
    blurPx > 0
      ? { filter: `blur(${blurPx}px)`, transform: 'scale(1.06)' }
      : {};

  // For animated raster images (GIF / Animated WebP), swap to static poster when paused or reduced-motion
  const imageSrc =
    background.kind === 'image' && background.isAnimated && effectivePaused && background.posterUrl
      ? background.posterUrl
      : resolvedUrl;

  const wrapperClass =
    variant === 'fullscreen'
      ? `fixed inset-0 z-0 pointer-events-none overflow-hidden select-none ${className}`
      : `absolute inset-0 z-0 pointer-events-none overflow-hidden select-none ${className}`;

  return (
    <div
      className={wrapperClass}
      aria-hidden={!isThumbnail}
      data-testid={variant === 'fullscreen' ? 'theme-backdrop-fullscreen' : 'theme-backdrop-preview'}
      data-animation-paused={effectivePaused ? 'true' : 'false'}
    >
      {background.kind === 'preset' && (
        <div className="w-full h-full" style={mediaStyle}>
          <PresetAnimatedBackdrop
            presetKey={background.source}
            effectivePaused={effectivePaused}
          />
        </div>
      )}

      {background.kind === 'image' && imageSrc && (
        <img
          src={imageSrc}
          alt={isThumbnail ? background.alt || background.fileName || 'Hình nền theme' : ''}
          loading={isThumbnail ? 'lazy' : 'eager'}
          decoding="async"
          className={`w-full h-full object-cover ${posClass}`}
          style={mediaStyle}
        />
      )}

      {background.kind === 'video' && resolvedUrl && (
        <video
          ref={videoRef}
          src={resolvedUrl}
          poster={background.posterUrl}
          autoPlay={!effectivePaused}
          muted
          loop
          playsInline
          preload={isThumbnail ? 'metadata' : 'auto'}
          aria-hidden="true"
          className={`w-full h-full object-cover ${posClass}`}
          style={mediaStyle}
        />
      )}

      {/* Theme-synced readability scrim to prevent visual distraction & harmonize with Light/Dark mode */}
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: scrimColor,
          opacity: overlayOpacity,
        }}
      />
    </div>
  );
}
