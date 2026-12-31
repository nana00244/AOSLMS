import { useState } from 'react';
import { BookOpen, Download, Paperclip } from 'lucide-react';
import type { Assignment, Submission } from '../data';
import { downloadLearningFile, uploadLearningFile } from '../backend';
import {
  resourceFileError,
  resourceFormats,
  resourceLimitMB,
  webLink,
  youtubeEmbed,
} from '../services/resourceMedia';
import { useStore } from '../store';
import { Button, Field, Modal } from './ui';
import { Attachment, Handout, LinkedPreview } from './ResourceReader';
import { ReadingProgress } from './ReadingProgress';

export function CourseworkFile({
  item,
  inline = false,
}: {
  item: Assignment | Submission;
  inline?: boolean;
}) {
  const [view, setView] = useState<'file' | 'reading'>();
  const { notify, user } = useStore();
  const submission = 'assignmentId' in item;
  const kind = submission ? 'submission' : 'assignment';
  const label = submission ? 'submitted file' : 'assignment file';
  const name = item.filename || item.storagePath?.split('/').pop() || label;
  const title = submission ? 'Submitted work' : item.title;
  const text = (submission ? item.text : item.description) || '';
  const linkedVideo = text
    .match(/https?:\/\/[^\s<>"']+/gi)
    ?.map((value) => value.replace(/[.,;!?)\]]+$/, ''))
    .find((value) => youtubeEmbed(value));
  const url = (submission ? webLink(item.link)?.href : undefined) || linkedVideo;
  const readingLabel = submission ? 'submission' : 'instructions';
  const reading = view === 'reading';
  const toggle = (next: 'file' | 'reading') => setView(view === next ? undefined : next);
  const preview = view && (
    <ReadingProgress
      scope={kind}
      userId={user?.id}
      resource={
        reading
          ? { id: item.id, content: text, url }
          : { id: item.id, storagePath: item.storagePath, filename: item.filename }
      }
    >
      <div className="resource-reader coursework-preview">
        {reading ? (
          <>
            <LinkedPreview title={title} url={url} />
            {text.trim() && <Handout text={text} />}
          </>
        ) : (
          <>
            <div className="reader-row">
              <strong>{name}</strong>
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  void downloadLearningFile(
                    item.storagePath!,
                    submission ? { submissionId: item.id } : { assignmentId: item.id },
                  ).catch((e) => notify(e.message))
                }
              >
                <Download size={16} />
                Download {label}
              </Button>
            </div>
            <Attachment key={item.storagePath} resource={item} kind={kind} />
          </>
        )}
      </div>
    </ReadingProgress>
  );
  return (
    <>
      {item.storagePath ? (
        <Button
          variant="secondary"
          type="button"
          className="coursework-file"
          title={name}
          aria-expanded={inline ? view === 'file' : undefined}
          onClick={() => toggle('file')}
        >
          <Paperclip size={16} />
          {inline && view === 'file' ? 'Hide' : 'View'} {label}
        </Button>
      ) : item.filename ? (
        <p>{item.filename} (file unavailable)</p>
      ) : null}
      {(!!text.trim() || url) && (
        <Button
          variant="ghost"
          type="button"
          className="coursework-file"
          aria-expanded={inline ? reading : undefined}
          onClick={() => toggle('reading')}
        >
          <BookOpen size={16} />
          {inline && reading ? 'Hide' : 'Read'} {readingLabel}
        </Button>
      )}
      {preview &&
        (inline ? (
          preview
        ) : (
          <Modal wide title={title} onClose={() => setView(undefined)}>
            {preview}
          </Modal>
        ))}
    </>
  );
}
export function CourseworkUpload({
  assignment = false,
  disabled = false,
  required = false,
}: {
  assignment?: boolean;
  disabled?: boolean;
  required?: boolean;
}) {
  const { user } = useStore();
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const limit = assignment ? resourceLimitMB : 5;
  return (
    <>
      <Field
        label={assignment ? 'Assignment attachment' : 'Document (optional)'}
        hint={'PDF, Office, images, text, audio or video up to ' + limit + ' MB.'}
      >
        <input
          name="file"
          type="file"
          disabled={disabled}
          required={required}
          accept={Object.keys(resourceFormats)
            .map((ext) => '.' + ext)
            .join(',')}
          onChange={(e) => {
            const next = e.target.files?.[0];
            const problem = next ? resourceFileError(next, limit) : '';
            e.target.setCustomValidity(problem);
            setError(problem);
            setFile(problem ? undefined : next);
            setShow(false);
          }}
        />
      </Field>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {file && (
        <div className="resource-reader coursework-preview">
          <Button
            type="button"
            variant="secondary"
            aria-expanded={show}
            onClick={() => setShow(!show)}
          >
            {show ? 'Hide preview' : 'Preview selected file'}
          </Button>
          {show && (
            <ReadingProgress
              userId={user?.id}
              scope={assignment ? 'assignment' : 'submission'}
              draft={file}
              resource={{ id: 'local', filename: file.name }}
            >
              <Attachment resource={{ id: 'local', filename: file.name }} file={file} />
            </ReadingProgress>
          )}
        </div>
      )}
    </>
  );
}

export function AssignmentAttachmentEditor({
  assignment,
  onClose,
}: {
  assignment: Assignment;
  onClose: () => void;
}) {
  const { update, notify } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      wide
      title={'Attachment for ' + assignment.title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <CourseworkFile item={assignment} inline />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const file = new FormData(e.currentTarget).get('file');
          if (busy || !(file instanceof File)) return;
          setBusy(true);
          setError('');
          try {
            const storagePath = await uploadLearningFile(file, 'assignment');
            if (
              await update((state) => {
                const current = state.assignments.find((a) => a.id === assignment.id);
                if (!current || current.storagePath !== assignment.storagePath)
                  throw Error('The assignment changed. Reopen it and try again.');
                return {
                  ...state,
                  assignments: state.assignments.map((a) =>
                    a.id === assignment.id ? { ...a, filename: file.name, storagePath } : a,
                  ),
                };
              }, 'Updated attachment for ' + assignment.title)
            ) {
              notify('Assignment attachment saved.');
              onClose();
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not upload the file.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <CourseworkUpload assignment required disabled={busy} />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Uploading…' : 'Save attachment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
