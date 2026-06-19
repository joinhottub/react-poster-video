'use client';

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type VideoHTMLAttributes,
} from 'react';

export interface VideoSource {
  src: string;
  /** MIME type, e.g. "video/webm" or "video/mp4" (default). */
  type?: string;
}

export interface PosterVideoProps {
  /** The static image — this is the real header. It paints immediately (SSR). */
  poster: string;
  /** A single MP4 source. Shorthand for `sources={[{ src }]}`. */
  src?: string;
  /** Multiple sources (e.g. webm + mp4) for codec coverage. Takes precedence over `src`. */
  sources?: VideoSource[];
  /** Alt text for the poster image. Decorative by default. */
  alt?: string;
  /** Class applied to the wrapper element. */
  className?: string;
  /** Style applied to the wrapper. Set sizing here (e.g. `aspectRatio` or `height`). */
  style?: CSSProperties;
  /** `object-fit` for both poster and video. Default `"cover"`. */
  objectFit?: CSSProperties['objectFit'];
  /** `object-position` for the crop, e.g. `"70% 40%"`. */
  objectPosition?: string;
  /** Fade-in duration once the video can actually play. Default `600`ms. */
  crossfadeMs?: number;
  /** Loop the video. Default `true`. */
  loop?: boolean;
  /** Only play while the element is on-screen (and pause when it leaves). Default `true`. */
  playWhenVisible?: boolean;
  /** IntersectionObserver rootMargin used when `playWhenVisible`. Default `"200px"`. */
  rootMargin?: string;
  /** Skip the video entirely for `prefers-reduced-motion: reduce`. Default `true`. */
  respectReducedMotion?: boolean;
  /** Called once the video is genuinely playing and revealed. */
  onReady?: () => void;
  /** Overlay content rendered on top (gradients, headings, CTAs). */
  children?: ReactNode;
  /** Extra attributes passed through to the underlying `<video>`. */
  videoProps?: Omit<
    VideoHTMLAttributes<HTMLVideoElement>,
    'src' | 'poster' | 'muted' | 'loop' | 'autoPlay' | 'playsInline' | 'children'
  >;
}

/**
 * Poster-first autoplay cover video for React.
 *
 * The poster image *is* the header — it's the SSR markup and paints instantly.
 * A muted loop fades in on top only once it can genuinely play, so a slow
 * connection, a decode failure, or a blocked autoplay simply leaves the photo
 * showing (never a black flash or broken state). It also:
 *
 *  - never mounts the video for `prefers-reduced-motion: reduce` viewers;
 *  - only plays while on-screen (IntersectionObserver) and pauses when the tab
 *    is hidden, to save battery/bandwidth;
 *  - works around the React autoplay footgun: the JSX `muted` prop can render as
 *    an attribute without setting the DOM `.muted` *property*, so the browser
 *    sees an unmuted video and blocks autoplay. We set `.muted = true` on the
 *    element and call `.play()` imperatively.
 */
export function PosterVideo({
  poster,
  src,
  sources,
  alt = '',
  className,
  style,
  objectFit = 'cover',
  objectPosition,
  crossfadeMs = 600,
  loop = true,
  playWhenVisible = true,
  rootMargin = '200px',
  respectReducedMotion = true,
  onReady,
  children,
  videoProps,
}: PosterVideoProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  // When not gating on visibility, treat as always in view. When gating, start
  // false so SSR/first paint is poster-only until the observer fires.
  const [inView, setInView] = useState(!playWhenVisible);
  const [ready, setReady] = useState(false);

  // prefers-reduced-motion (live — respond if the user changes it).
  useEffect(() => {
    if (!respectReducedMotion || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, [respectReducedMotion]);

  // Visibility gating.
  useEffect(() => {
    if (!playWhenVisible) {
      setInView(true);
      return;
    }
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true); // can't observe → don't withhold the video
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting);
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [playWhenVisible, rootMargin]);

  const shouldPlay = !reduced && inView;

  // Imperative mute + play / pause. `.muted` as a property (not just attribute)
  // is what lets the browser permit muted autoplay.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (shouldPlay) {
      v.muted = true;
      v.play()
        .then(() => setReady(true))
        .catch(() => {
          /* autoplay refused — poster stays, no broken state */
        });
    } else {
      try {
        v.pause();
      } catch {
        /* ignore */
      }
    }
  }, [shouldPlay]);

  // Pause on tab-hide; resume when visible again (if still on-screen).
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      const v = videoRef.current;
      if (!v) return;
      if (document.hidden) {
        try {
          v.pause();
        } catch {
          /* ignore */
        }
      } else if (shouldPlay) {
        v.muted = true;
        v.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [shouldPlay]);

  useEffect(() => {
    if (ready) onReady?.();
  }, [ready, onReady]);

  const wrapperStyle: CSSProperties = { position: 'relative', overflow: 'hidden', ...style };
  const layerStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit,
    objectPosition,
  };

  const resolvedSources: VideoSource[] = sources ?? (src ? [{ src }] : []);

  return (
    <div ref={wrapperRef} className={className} style={wrapperStyle}>
      {/* The poster is the real, instantly-painted header. */}
      <img src={poster} alt={alt} loading="eager" decoding="async" style={layerStyle} />
      {shouldPlay && resolvedSources.length > 0 && (
        <video
          ref={videoRef}
          poster={poster}
          muted
          loop={loop}
          autoPlay
          playsInline
          preload="auto"
          aria-hidden
          {...videoProps}
          onPlaying={() => setReady(true)}
          style={{
            ...layerStyle,
            opacity: ready ? 1 : 0,
            transition: `opacity ${crossfadeMs}ms ease`,
          }}
        >
          {resolvedSources.map((s, i) => (
            <source key={i} src={s.src} type={s.type ?? 'video/mp4'} />
          ))}
        </video>
      )}
      {children}
    </div>
  );
}
