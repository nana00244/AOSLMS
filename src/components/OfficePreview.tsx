import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Minimize2 } from 'lucide-react';
import { Button } from './ui';
import type { DocxScrollViewer } from '@silurus/ooxml/docx';
import type { PptxScrollViewer } from '@silurus/ooxml/pptx';
import type { XlsxViewer } from '@silurus/ooxml/xlsx';

type Viewer = DocxScrollViewer | PptxScrollViewer | XlsxViewer;

export function OfficePreview({
  blob,
  ext,
  showText,
}: {
  blob: Blob;
  ext: string;
  showText: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [partial, setPartial] = useState(false);
  const legacy = ext.length === 3;
  useEffect(() => {
    const container = host.current!;
    let closed = false;
    function failed() {
      if (!closed) {
        setExpanded(false);
        setStatus('failed');
      }
    }
    function reportPosition(label: string) {
      return (index: number, count: number) => {
        if (!closed) setPosition(label + ' ' + (index + 1) + ' of ' + count);
      };
    }
    async function open() {
      const { chartEx, threeD, regionMap, tiff } = await import('../services/officeRenderers');
      const options = {
        chartEx,
        threeD,
        regionMap,
        tiff,
        enableHyperlinks: false,
        enableTextSelection: true,
        resourceLimits: { maxTotalInflatedBytes: 192 * 1024 * 1024, maxArchiveEntries: 10000 },
        gap: 10,
        onError: failed,
        onPartFailure: () => {
          if (!closed) setPartial(true);
        },
        onScaleChange: (value: number) => {
          if (!closed) setScale(value);
        },
      };
      let current: Viewer;
      if (ext.startsWith('doc')) {
        const { DocxScrollViewer } = await import('@silurus/ooxml/docx');
        const legacyDoc = legacy
          ? (await import('@silurus/ooxml-legacy-office/doc')).legacyDoc
          : undefined;
        if (closed) return;
        current = new DocxScrollViewer(container, {
          ...options,
          legacyDoc,
          onVisiblePageChange: reportPosition('Page'),
        });
      } else if (ext.startsWith('ppt')) {
        const { PptxScrollViewer } = await import('@silurus/ooxml/pptx');
        const legacyPpt = legacy
          ? (await import('@silurus/ooxml-legacy-office/ppt')).legacyPpt
          : undefined;
        if (closed) return;
        current = new PptxScrollViewer(container, {
          ...options,
          legacyPpt,
          onVisibleSlideChange: reportPosition('Slide'),
        });
      } else {
        const { XlsxViewer } = await import('@silurus/ooxml/xlsx');
        const legacyXls = legacy
          ? (await import('@silurus/ooxml-legacy-office/xls')).legacyXls
          : undefined;
        if (closed) return;
        current = new XlsxViewer(container, {
          ...options,
          legacyXls,
          showZoomSlider: false,
          onSheetChange: reportPosition('Sheet'),
        });
      }
      viewer.current = current;
      const bytes = await blob.arrayBuffer();
      if (closed) return;
      await current.load(bytes);
      if (!closed) {
        setScale(current.getScale());
        setStatus((previous) => (previous === 'failed' ? 'failed' : 'ready'));
      }
    }
    open().catch(failed);
    return () => {
      closed = true;
      viewer.current?.destroy();
      viewer.current = undefined;
      container.replaceChildren();
    };
  }, [blob, ext, legacy]);

  const ready = status === 'ready';
  return (
    <section
      aria-label="Office preview"
      className={'office-preview' + (expanded ? ' office-expanded' : '')}
    >
      <div className="reader-row">
        {ready && (
          <>
            <span>{position}</span>
            <Button
              type="button"
              variant="secondary"
              aria-label="Zoom out"
              disabled={scale <= 0.1}
              onClick={() => viewer.current?.setScale(scale / 1.25)}
            >
              <Minus size={16} />
            </Button>
            <span aria-live="polite">{Math.round(scale * 100)}%</span>
            <Button
              type="button"
              variant="secondary"
              aria-label="Zoom in"
              disabled={scale >= 4}
              onClick={() => viewer.current?.setScale(scale * 1.25)}
            >
              <Plus size={16} />
            </Button>
            <Button type="button" variant="secondary" onClick={() => viewer.current?.fitWidth()}>
              Fit width
            </Button>
            <Button
              type="button"
              variant="secondary"
              aria-label={expanded ? 'Restore preview' : 'Expand preview'}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </Button>
          </>
        )}
        {!legacy && (
          <Button type="button" variant="ghost" className="office-text-button" onClick={showText}>
            Text view
          </Button>
        )}
      </div>
      {status === 'loading' && <p role="status">Preparing formatted preview…</p>}
      {status === 'failed' && (
        <p role="alert">
          This file couldn’t be displayed.{' '}
          {legacy
            ? 'Try a newer Office format or a PDF.'
            : 'Try text view or open an unprotected copy.'}
        </p>
      )}
      {ready && (partial || legacy) && (
        <p role="status">
          Some parts of this {legacy ? 'older ' : ''}file may appear differently or be missing.
        </p>
      )}
      <div
        ref={host}
        className="office-surface"
        tabIndex={0}
        hidden={status === 'failed'}
        aria-busy={!ready}
      />
    </section>
  );
}
