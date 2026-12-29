import { lazy, Suspense, useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { downloadLearningFile, previewLearningFile } from '../backend';
import type { Resource } from '../data';
import { download, useStore } from '../store';
import { extension, resourceFormats, webLink, youtubeEmbed } from '../services/resourceMedia';
import { Badge, Button, Modal } from './ui';
import { OfficePreview } from './OfficePreview';
import './resource-reader.css';

const PdfPreview = lazy(() => import('./PdfPreview'));

function Handout({ text }: { text: string }) {
  const [size, setSize] = useState(18);
  return (
    <section className="handout">
      <div className="reader-row">
        <span>Text size</span>
        <Button
          variant="secondary"
          aria-label="Decrease text size"
          disabled={size <= 16}
          onClick={() => setSize(size - 2)}
        >
          A−
        </Button>
        <span aria-live="polite">{size} px</span>
        <Button
          variant="secondary"
          aria-label="Increase text size"
          disabled={size >= 28}
          onClick={() => setSize(size + 2)}
        >
          A+
        </Button>
      </div>
      <article dir="auto" style={{ fontSize: size }}>
        {text}
      </article>
    </section>
  );
}

function legacyFile(data: string) {
  const bytes = atob(data.slice(data.indexOf(',') + 1));
  return new Blob([Uint8Array.from(bytes, (c) => c.charCodeAt(0))]);
}

function OfficeAttachment({ blob, ext }: { blob: Blob; ext: string }) {
  const [text, setText] = useState<string>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  async function showText() {
    if (loading) return;
    setLoading(true);
    setError(false);
    try {
      setText(await (await import('../services/officePreview')).officePreview(blob, ext));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  if (text)
    return (
      <>
        <Button variant="secondary" onClick={() => setText(undefined)}>
          Formatted view
        </Button>
        <Handout text={text} />
      </>
    );
  return (
    <>
      <OfficePreview blob={blob} ext={ext} showText={showText} />
      {loading && <p role="status">Reading text…</p>}
      {error && <p role="alert">Text view is unavailable for this file.</p>}
    </>
  );
}

function Attachment({ resource: r }: { resource: Resource }) {
  const ext = extension(r.filename || r.storagePath || r.type);
  const kind = resourceFormats[ext]?.split('/')[0];
  const [preview, setPreview] = useState<{
    url?: string;
    text?: string;
    pdf?: Blob;
    office?: Blob;
    error?: string;
  }>({});
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    async function load() {
      if (!Object.hasOwn(resourceFormats, ext))
        throw Error('This file format does not have a preview.');
      const blob = r.storagePath
        ? await previewLearningFile(r.id, r.storagePath, controller.signal)
        : legacyFile(r.url!);
      if (controller.signal.aborted) return;
      if (['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt'].includes(ext))
        return setPreview({ office: blob });
      if (ext === 'pdf') return setPreview({ pdf: blob });
      if (['image', 'audio', 'video'].includes(kind)) {
        url = URL.createObjectURL(blob.slice(0, blob.size, resourceFormats[ext]));
        return setPreview({ url });
      }
      if (ext === 'txt' && blob.size > 2 * 1024 * 1024)
        throw Error(
          'This text file exceeds the 2 MB preview limit. Download it to read the full text.',
        );
      const text =
        ext === 'txt'
          ? await blob.text()
          : await (await import('../services/officePreview')).officePreview(blob, ext);
      if (!controller.signal.aborted)
        setPreview(
          text.trim()
            ? { text }
            : { error: 'No readable text found. Download the file to see its original layout.' },
        );
    }
    load().catch((error) => {
      if (!controller.signal.aborted)
        setPreview({
          error:
            error instanceof Error
              ? error.message
              : 'Preview unavailable. Try downloading the file.',
        });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [r.id, r.storagePath, r.url, ext, kind]);
  const failed = () =>
    setPreview({ error: 'This device couldn’t display the file. Try downloading it.' });
  if (preview.office) return <OfficeAttachment blob={preview.office} ext={ext} />;
  if (preview.error) return <p role="alert">{preview.error}</p>;
  if (preview.text)
    return (
      <>
        {ext === 'csv' && <p>CSV preview</p>}
        <Handout text={preview.text} />
      </>
    );
  const loading = <p role="status">Opening attachment…</p>;
  if (preview.pdf)
    return (
      <Suspense fallback={loading}>
        <PdfPreview blob={preview.pdf} />
      </Suspense>
    );
  if (!preview.url) return loading;
  if (kind === 'image') return <img src={preview.url} alt={r.title} onError={failed} />;
  if (kind === 'audio') return <audio controls src={preview.url} onError={failed} />;
  return <video controls playsInline src={preview.url} onError={failed} />;
}

export function ResourceReader({
  resource: r,
  onClose,
}: {
  resource: Resource;
  onClose: () => void;
}) {
  const { notify } = useStore();
  const embed = youtubeEmbed(r.url);
  const link = webLink(r.url);
  const attached = r.storagePath || r.url?.startsWith('data:');
  return (
    <Modal wide title={r.title} onClose={onClose}>
      <div className="resource-reader">
        <div className="reader-row">
          <Badge tone="blue">{r.category}</Badge>
          <strong>{r.subject}</strong>
          <span>{r.date}</span>
        </div>
        {r.description && <p>{r.description}</p>}
        {embed && (
          <iframe
            title={r.title}
            src={embed}
            allow="fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {link && (
          <a
            className="btn btn-secondary"
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {embed ? 'Watch on YouTube' : 'Open link'} <ExternalLink size={16} />
          </a>
        )}
        {attached && (
          <>
            <div className="reader-row">
              <strong>{r.filename || 'Attachment'}</strong>
              {r.storagePath ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void downloadLearningFile(r.storagePath!).catch((e) => notify(e.message))
                  }
                >
                  <Download size={16} />
                  Download file
                </Button>
              ) : (
                <a className="btn btn-secondary" download={r.filename || r.title} href={r.url}>
                  Download file
                </a>
              )}
            </div>
            <Attachment key={r.storagePath || r.filename} resource={r} />
          </>
        )}
        {r.content && (
          <>
            <Handout text={r.content} />
            <Button variant="secondary" onClick={() => download(r.title + '.txt', r.content)}>
              <Download size={16} />
              Download text
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
