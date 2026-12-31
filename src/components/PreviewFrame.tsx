import { useBookmark, type Part } from './ReadingProgress';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize, Minimize, Minus, Plus } from 'lucide-react';
import { Button } from './ui';

type Zoom = {
  scale: number;
  min: number;
  max: number;
  change: (value: number) => void;
  step?: number;
};

export function usePreviewZoom(min = 0.5, max = 3, part: Part = 'file'): Zoom {
  const mark = useBookmark(part);
  const [scale, set] = useState(() => Math.min(max, Math.max(min, mark.zoom || 1)));
  function change(value: number) {
    set(value);
    mark.setZoom(value);
  }
  return { scale, change, min, max, step: 0.25 };
}

function ZoomButtons({ scale, change, min, max, step }: Zoom) {
  return (
    <div className="preview-zoom" role="group" aria-label="Zoom">
      <Button
        type="button"
        variant="secondary"
        aria-label="Zoom out"
        disabled={scale <= min}
        onClick={() => change(Math.max(min, step ? scale - step : scale / 1.25))}
      >
        <Minus size={17} />
      </Button>
      <Button
        type="button"
        variant="secondary"
        title="Reset zoom to 100%"
        aria-label="Reset zoom to 100%"
        onClick={() => change(1)}
      >
        <span aria-live="polite">{Math.round(scale * 100)}%</span>
      </Button>
      <Button
        type="button"
        variant="secondary"
        aria-label="Zoom in"
        disabled={scale >= max}
        onClick={() => change(Math.min(max, step ? scale + step : scale * 1.25))}
      >
        <Plus size={17} />
      </Button>
    </div>
  );
}

// Keep the same player, iframe or document mounted when switching modes.
export function PreviewFrame({
  label,
  zoom,
  tools,
  children,
  className = '',
}: {
  label: string;
  zoom?: Zoom;
  tools?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const frame = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [full, setFull] = useState(false);
  function exit() {
    const el = frame.current;
    if (el && document.fullscreenElement === el)
      void document.exitFullscreen().catch(() => setFull(false));
    else setFull(false);
  }
  function enter() {
    const el = frame.current;
    if (!el) return;
    setFull(true);
    // The viewport layout also works on phones and in restricted browser tabs.
    if (document.fullscreenEnabled && el.requestFullscreen)
      void el.requestFullscreen().catch(() => {});
  }
  useLayoutEffect(() => {
    if (!full) return;
    const el = frame.current!;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    toggle.current?.focus({ preventScroll: true });
    function changed() {
      if (!document.fullscreenElement) setFull(false);
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        exit();
        return;
      }
      if (e.key !== 'Tab') return;
      const controls = Array.from(
        el.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],[tabindex="0"],iframe,video[controls],audio[controls]',
        ),
      ).filter((node) => node.getClientRects().length);
      const first = controls[0],
        last = controls.at(-1);
      e.stopPropagation();
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('keydown', keys, true);
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('keydown', keys, true);
      if (el.isConnected) toggle.current?.focus({ preventScroll: true });
    };
  }, [full]);
  return (
    <section
      ref={frame}
      aria-label={label}
      className={'preview-frame ' + className + (full ? ' preview-full' : '')}
    >
      <div className="preview-toolbar">
        {tools && <div className="preview-tools">{tools}</div>}
        {zoom && <ZoomButtons {...zoom} />}
        <button
          type="button"
          className="btn btn-secondary preview-toggle"
          ref={toggle}
          onClick={full ? exit : enter}
        >
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
          {full ? 'Exit full screen' : 'Full screen'}
        </button>
      </div>
      {children}
    </section>
  );
}

export function MediaPreview({
  label,
  children,
  tools,
  web = false,
  part = 'file',
}: {
  label: string;
  children: ReactNode;
  tools?: ReactNode;
  web?: boolean;
  part?: Part;
}) {
  const zoom = usePreviewZoom(0.5, 3, part);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (zoom.scale <= 1) viewport.current?.scrollTo(0, 0);
  }, [zoom.scale]);
  return (
    <PreviewFrame
      label={label}
      zoom={zoom}
      tools={tools}
      className={web ? 'preview-web' : 'preview-media'}
    >
      <div ref={viewport} className="preview-viewport" tabIndex={0} aria-label={label + ' content'}>
        <div
          className="preview-bounds"
          style={{ width: zoom.scale * 100 + '%', height: zoom.scale * 100 + '%' }}
        >
          <div
            className="preview-scale"
            style={{
              width: 100 / zoom.scale + '%',
              height: 100 / zoom.scale + '%',
              transform: 'scale(' + zoom.scale + ')',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </PreviewFrame>
  );
}
