import { useBookmark } from './ReadingProgress';
import { useEffect, useRef, useState } from 'react';
import { PreviewFrame } from './PreviewFrame';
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
  const mark = useBookmark();
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState('');
  const [partial, setPartial] = useState(false);
  const legacy = ext.length === 3;
  useEffect(() => {
    const container = host.current!;
    let closed = false,
      restored = false;
    function failed() {
      if (!closed) {
        setStatus('failed');
      }
    }
    function reportPosition(label: string) {
      return (index: number, count: number) => {
        if (!closed && restored) mark.save({ page: index + 1 });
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
          onViewportChange: ({ x, y }) => {
            if (!closed && restored) mark.save({ x: Math.max(0, x), y: Math.max(0, y) });
          },
          onSheetChange: reportPosition('Sheet'),
        });
      }
      viewer.current = current;
      const bytes = await blob.arrayBuffer();
      if (closed) return;
      await current.load(bytes);
      if (closed) return;
      try {
        if ('goToSheet' in current && mark.page > 1)
          await current.goToSheet(Math.min(mark.page, current.sheetCount) - 1);
        if (closed) return;
        if (mark.zoom) current.setScale(mark.zoom);
        if ('scrollToPage' in current && mark.page > 1) {
          if (!current.layoutComplete) await current.waitUntilLayoutComplete();
          if (!closed)
            current.scrollToPage(Math.min(mark.page, current.pageCount) - 1, { behavior: 'auto' });
        } else if ('scrollToSlide' in current && mark.page > 1)
          current.scrollToSlide(Math.min(mark.page, current.slideCount) - 1, { behavior: 'auto' });
        else if ('setViewportOffset' in current && (mark.x || mark.y))
          await current.setViewportOffset({ x: mark.x, y: mark.y });
      } catch {
        /* A revised file may no longer have this page or sheet. */
      }
      restored = true;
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
  }, [blob, ext, legacy, mark]);

  const ready = status === 'ready';
  return (
    <PreviewFrame
      label="Office preview"
      className="office-preview"
      zoom={
        ready
          ? {
              scale,
              min: 0.1,
              max: 4,
              change: (value) => {
                viewer.current?.setScale(value);
                mark.setZoom(value);
              },
            }
          : undefined
      }
      tools={
        <>
          {ready && (
            <>
              <span>{position}</span>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  viewer.current?.fitWidth();
                  mark.setZoom(0);
                }}
              >
                Fit width
              </Button>
            </>
          )}
          {!legacy && (
            <Button type="button" variant="ghost" onClick={showText}>
              Text view
            </Button>
          )}
        </>
      }
    >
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
    </PreviewFrame>
  );
}
