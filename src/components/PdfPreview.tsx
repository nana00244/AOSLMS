import { useBookmark } from './ReadingProgress';
import { PreviewFrame, usePreviewZoom } from './PreviewFrame';
import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from './ui';

GlobalWorkerOptions.workerSrc = worker;

export default function PdfPreview({ blob }: { blob: Blob }) {
  const mark = useBookmark();
  const [page, setPage] = useState(mark.page);
  const restore = useRef(true);
  function turn(next: number) {
    restore.current = false;
    mark.save({ page: next, x: 0, y: 0 });
    setPage(next);
  }
  const zoom = usePreviewZoom();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  useEffect(() => {
    const host = viewportRef.current!;
    const observer = new ResizeObserver(() => setAvailable(host.clientWidth));
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    viewportRef.current?.scrollTo(0, 0);
  }, [page]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let closed = false;
    let task: ReturnType<typeof getDocument> | undefined;
    blob
      .arrayBuffer()
      .then(async (data) => {
        if (closed) return;
        task = getDocument({ data, useWasm: false, maxImageSize: 32000000 });
        const pdf = await task.promise;
        if (!closed) {
          setPage(Math.min(mark.page, pdf.numPages));
          setDoc(pdf);
        }
      })
      .catch(() => {
        if (!closed) setError(true);
      });
    return () => {
      closed = true;
      void task?.destroy();
    };
  }, [blob, mark]);
  useEffect(() => {
    if (!doc || !available) return;
    let closed = false;
    let cancel: (() => void) | undefined;
    setLoading(true);
    doc
      .getPage(page)
      .then(async (sheet) => {
        if (closed || !canvas.current) return;
        const target = canvas.current;
        const { width, height } = sheet.getViewport({ scale: 1 });
        // Re-render at the displayed resolution, bounded for memory-limited devices.
        const desired = available * zoom.scale * Math.min(window.devicePixelRatio || 1, 2);
        const scale = Math.min(
          Math.max(1200, desired) / width,
          4096 / width,
          5200 / height,
          Math.sqrt(10_000_000 / (width * height)),
        );
        const viewport = sheet.getViewport({ scale });
        target.width = viewport.width;
        target.height = viewport.height;
        const render = sheet.render({ canvas: target, viewport });
        cancel = () => render.cancel();
        await render.promise;
        if (!closed) {
          const el = viewportRef.current;
          if (restore.current && el) {
            restore.current = false;
            el.scrollTo(
              mark.x * (el.scrollWidth - el.clientWidth),
              mark.y * (el.scrollHeight - el.clientHeight),
            );
          }
          setLoading(false);
        }
      })
      .catch(() => {
        if (!closed) setError(true);
      });
    return () => {
      closed = true;
      cancel?.();
    };
  }, [doc, page, available, zoom.scale]);
  if (error)
    return (
      <p role="alert">This PDF couldn’t be displayed. Download it to open it in a PDF reader.</p>
    );
  return (
    <PreviewFrame
      className="preview-pdf"
      label="PDF preview"
      zoom={zoom}
      tools={
        doc && (
          <>
            {' '}
            <Button
              type="button"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => turn(page - 1)}
            >
              Previous
            </Button>
            <span aria-live="polite">
              Page {page} of {doc.numPages}
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={page >= doc.numPages}
              onClick={() => turn(page + 1)}
            >
              Next
            </Button>
          </>
        )
      }
    >
      <div
        ref={viewportRef}
        className="preview-viewport"
        tabIndex={0}
        aria-label="PDF pages"
        onScroll={(e) => {
          if (restore.current || loading) return;
          const el = e.currentTarget;
          mark.save({
            page,
            x: Math.max(0, el.scrollLeft / Math.max(1, el.scrollWidth - el.clientWidth)),
            y: Math.max(0, el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)),
          });
        }}
        aria-busy={loading}
      >
        {loading && !doc && <p role="status">Opening page…</p>}
        <canvas
          hidden={!doc}
          style={{ width: zoom.scale * 100 + '%' }}
          ref={canvas}
          aria-label={'PDF page ' + page}
        />
      </div>
    </PreviewFrame>
  );
}
