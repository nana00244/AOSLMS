import { ReadingProgress, useBookmark } from './ReadingProgress';
import { YouTubeVideo, RecordedMedia } from './ResourceVideo';
import { PreviewFrame, usePreviewZoom, MediaPreview } from './PreviewFrame';
import { lazy, Suspense, useEffect, useState, useLayoutEffect, useRef } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { downloadLearningFile, previewLearningFile } from '../backend';
import type { Resource } from '../data';
import { download, useStore } from '../store';
import { extension, resourceFormats, webLink, youtubeEmbed } from '../services/resourceMedia';
import { Badge, Button, Modal } from './ui';
import { OfficePreview } from './OfficePreview';
import './resource-reader.css';

const PdfPreview = lazy(() => import('./PdfPreview'));

export function Handout({
  text,
  part = 'text',
}: {
  text: string;
  part?: 'text' | 'plain' | 'file';
}) {
  const zoom = usePreviewZoom(0.75, 3, part);
  const mark = useBookmark(part);
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = viewport.current!;
    el.scrollTop = mark.y * (el.scrollHeight - el.clientHeight);
  }, [mark]);

  return (
    <PreviewFrame className="handout" label="Text preview" zoom={zoom}>
      <div
        className="preview-viewport"
        tabIndex={0}
        aria-label="Reading area"
        ref={viewport}
        onScroll={(event) => {
          const el = event.currentTarget;
          const max = el.scrollHeight - el.clientHeight;
          if (max > 0) mark.save({ y: Math.max(0, Math.min(1, el.scrollTop / max)) });
        }}
      >
        <article dir="auto" style={{ fontSize: 18 * zoom.scale }}>
          {text}
        </article>
      </div>
    </PreviewFrame>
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
        <Button type="button" variant="secondary" onClick={() => setText(undefined)}>
          Formatted view
        </Button>
        <Handout text={text} part="plain" />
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

export function Attachment({
  resource: r,
  kind: source = 'resource',
  file,
}: {
  resource: Pick<Resource, 'id' | 'filename' | 'storagePath' | 'url'> &
    Partial<Pick<Resource, 'type' | 'title'>>;
  kind?: 'resource' | 'assignment' | 'submission';
  file?: File;
}) {
  const ext = extension(file?.name || r.filename || r.storagePath || r.type || '');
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
      const blob =
        file ??
        (r.storagePath
          ? await previewLearningFile(
              source === 'resource'
                ? { resourceId: r.id }
                : source === 'assignment'
                  ? { assignmentId: r.id }
                  : { submissionId: r.id },
              r.storagePath,
              controller.signal,
            )
          : legacyFile(r.url!));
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
  }, [r.id, r.storagePath, r.url, ext, kind, source, file]);
  const failed = () =>
    setPreview({ error: 'This device couldn’t display the file. Try downloading it.' });
  if (preview.office) return <OfficeAttachment blob={preview.office} ext={ext} />;
  if (preview.error) return <p role="alert">{preview.error}</p>;
  if (preview.text)
    return (
      <>
        {ext === 'csv' && <p>CSV preview</p>}
        <Handout text={preview.text} part="file" />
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
  if (kind === 'image')
    return (
      <MediaPreview label="Image preview">
        <img
          src={preview.url}
          alt={r.title || r.filename || file?.name || 'Attachment'}
          onError={failed}
        />
      </MediaPreview>
    );
  if (kind === 'audio') return <RecordedMedia audio src={preview.url} onError={failed} />;
  return (
    <MediaPreview label="Video preview">
      <RecordedMedia src={preview.url} onError={failed} />
    </MediaPreview>
  );
}

export function LinkedPreview({ url, title }: { url?: string; title: string }) {
  const link = webLink(url);
  const embed = youtubeEmbed(url);
  return (
    <>
      {' '}
      {link && (
        <MediaPreview
          part="link"
          web={!embed}
          label={embed ? 'Video preview' : 'Web page preview'}
          tools={
            <a
              className="btn btn-secondary"
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {embed ? 'Watch on YouTube' : 'Open link'} <ExternalLink size={16} />
            </a>
          }
        >
          {embed ? (
            <YouTubeVideo title={title} embed={embed} />
          ) : (
            <iframe
              title={title}
              src={link.href.replace(/^http:/, 'https:')}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
            />
          )}
        </MediaPreview>
      )}
      {link && !embed && (
        <small>
          {link.hostname} · If this site blocks previews, use Open link to view it in a new tab.
        </small>
      )}
    </>
  );
}
export function ResourceReader({
  resource: r,
  onClose,
}: {
  resource: Resource;
  onClose: () => void;
}) {
  const { notify, user } = useStore();

  const attached = r.storagePath || r.url?.startsWith('data:');
  return (
    <Modal wide title={r.title} onClose={onClose}>
      <ReadingProgress resource={r} userId={user?.id}>
        <div className="resource-reader">
          <div className="reader-row">
            <Badge tone="blue">{r.category}</Badge>
            <strong>{r.subject}</strong>
            <span>{r.date}</span>
          </div>
          {r.description && <p>{r.description}</p>}
          <LinkedPreview url={r.url} title={r.title} />
          {attached && (
            <>
              <div className="reader-row">
                <strong>{r.filename || 'Attachment'}</strong>
                {r.storagePath ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      void downloadLearningFile(r.storagePath!, { resourceId: r.id }).catch((e) =>
                        notify(e.message),
                      )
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
              <Button
                type="button"
                variant="secondary"
                onClick={() => download(r.title + '.txt', r.content)}
              >
                <Download size={16} />
                Download text
              </Button>
            </>
          )}
        </div>
      </ReadingProgress>
    </Modal>
  );
}
