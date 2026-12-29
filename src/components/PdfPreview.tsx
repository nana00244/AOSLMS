import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Button } from './ui';

GlobalWorkerOptions.workerSrc = worker;

export default function PdfPreview({ blob }: { blob: Blob }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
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
        if (!closed) setDoc(pdf);
      })
      .catch(() => {
        if (!closed) setError(true);
      });
    return () => {
      closed = true;
      void task?.destroy();
    };
  }, [blob]);
  useEffect(() => {
    if (!doc) return;
    let closed = false;
    let cancel: (() => void) | undefined;
    setLoading(true);
    doc
      .getPage(page)
      .then(async (sheet) => {
        if (closed || !canvas.current) return;
        const target = canvas.current;
        const { width, height } = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({ scale: Math.min(1800 / width, 3000 / height) });
        target.width = viewport.width;
        target.height = viewport.height;
        const render = sheet.render({ canvas: target, viewport });
        cancel = () => render.cancel();
        await render.promise;
        if (!closed) setLoading(false);
      })
      .catch(() => {
        if (!closed) setError(true);
      });
    return () => {
      closed = true;
      cancel?.();
    };
  }, [doc, page]);
  if (error)
    return (
      <p role="alert">This PDF couldn’t be displayed. Download it to open it in a PDF reader.</p>
    );
  return (
    <>
      {doc && (
        <div className="reader-row">
          <Button
            type="button"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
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
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
      {loading && <p role="status">Opening page…</p>}
      <canvas hidden={loading} ref={canvas} aria-label={'PDF page ' + page} />
    </>
  );
}
