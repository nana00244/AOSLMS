import { useState } from 'react';
import { canSignClass } from '../backendAccess';
import { useStore } from '../store';
import { SignatureLine } from './ReportSheet';
import { Button, Field } from './ui';

// Trim blank paper before fitting the ink to the printed line. Re-encoding also
// bounds the stored size and discards camera metadata.
async function signatureImage(file: File) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5000000)
    throw Error('Choose a PNG or JPEG up to 5 MB.');
  const source = await createImageBitmap(file).catch(() => {
    throw Error('This image could not be read. Try another PNG or JPEG.');
  });
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
  const w = (canvas.width = Math.max(1, Math.round(source.width * scale)));
  const h = (canvas.height = Math.max(1, Math.round(source.height * scale)));
  const context = canvas.getContext('2d')!;
  context.drawImage(source, 0, 0, w, h);
  source.close();
  const pixels = context.getImageData(0, 0, w, h).data;
  let left = w,
    right = -1,
    top = h,
    bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (pixels[i + 3] < 32 || Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 215) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right <= left || bottom <= top)
    throw Error('Use dark ink on a white or transparent background.');
  const width = right - left + 1,
    height = bottom - top + 1;
  const fit = Math.min(1, 456 / width, 135 / height);
  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(width * fit));
  output.height = Math.max(1, Math.round(height * fit));
  output
    .getContext('2d')!
    .drawImage(canvas, left, top, width, height, 0, 0, output.width, output.height);
  return output.toDataURL('image/png');
}

export function ClassSignatureEditor({ classId }: { classId: string }) {
  const { data, user, update } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const image = data.classSignatures?.[classId];
  if (user?.role !== 'Administrator' && !canSignClass(user, classId)) return null;

  async function save(file?: File) {
    setBusy(true);
    setError('');
    try {
      const value = file ? await signatureImage(file) : undefined;
      const saved = await update(
        (state) => {
          const classSignatures = { ...state.classSignatures };
          if (value) classSignatures[classId] = value;
          else delete classSignatures[classId];
          return { ...state, classSignatures };
        },
        `Class teacher signature ${value ? 'updated' : 'removed'} for ${classId}`,
      );
      if (!saved) setError('Unable to save the signature. Try again.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Choose another image.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="editor-fieldset report-signature-editor" disabled={busy}>
      <legend>Class teacher’s signature for {classId}</legend>
      <SignatureLine image={image} />
      <div className="signature-controls">
        <p>Changes apply immediately to every {classId} report card this academic year.</p>
        <Field
          label={image ? 'Replace signature' : 'Upload signature'}
          hint="PNG or JPEG up to 5 MB. Use dark ink on a white or transparent background."
        >
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void save(file);
            }}
          />
        </Field>
        {busy && <span role="status">Saving signature…</span>}
        {error && <p role="alert">{error}</p>}
      </div>
      {image && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            if (
              window.confirm(
                `Remove the signature from every ${classId} report card this academic year?`,
              )
            )
              void save();
          }}
        >
          Remove signature
        </Button>
      )}
    </fieldset>
  );
}
