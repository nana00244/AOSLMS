import { type ChangeEvent } from 'react';
import type { SchoolImagePresentation } from '../data';
import { imagePresentation } from '../schoolImagePresentation';

type ImageValue = SchoolImagePresentation & { image: string };

export function SchoolImageControls({
  label,
  value,
  defaultDisplay = 'inline',
  images,
  onChange,
  onUpload,
}: {
  label: string;
  value: ImageValue;
  defaultDisplay?: 'background' | 'inline';
  images: { url: string; label: string }[];
  onChange: (patch: Partial<ImageValue>) => void;
  onUpload?: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const presentation = imagePresentation(value, defaultDisplay);
  return (
    <fieldset className="site-image-controls">
      <legend>{label}</legend>
      <p>Use a landscape photo for a background. Text stays editable on top of the image.</p>
      <div className="site-edit-grid">
        {onUpload && (
          <label className="site-edit-field">
            <span>Upload image</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onUpload} />
            <small>PNG, JPEG or WebP, up to 15 MB.</small>
          </label>
        )}
        <label className="site-edit-field">
          <span>Reuse a website image</span>
          <select value={value.image} onChange={(event) => onChange({ image: event.target.value })}>
            <option value="">No image</option>
            {images.map((image) => (
              <option key={image.url} value={image.url}>
                {image.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {value.image && (
        <>
          <div className="site-edit-grid">
            <label className="site-edit-field">
              <span>Image layout</span>
              <select
                value={presentation.display}
                onChange={(event) =>
                  onChange({
                    imageDisplay: event.target.value as SchoolImagePresentation['imageDisplay'],
                  })
                }
              >
                <option value="background">Background behind text</option>
                <option value="inline">Image beside text</option>
              </select>
            </label>
            <label className="site-edit-field">
              <span>Keep this part of the photo visible</span>
              <select
                value={presentation.position}
                onChange={(event) =>
                  onChange({
                    imagePosition: event.target.value as SchoolImagePresentation['imagePosition'],
                  })
                }
              >
                <option value="center">Centre</option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
              </select>
            </label>
            {presentation.display === 'background' && (
              <>
                <label className="site-edit-field">
                  <span>Text position</span>
                  <select
                    value={presentation.text}
                    onChange={(event) =>
                      onChange({
                        textPosition: event.target.value as SchoolImagePresentation['textPosition'],
                      })
                    }
                  >
                    <option value="left">Left</option>
                    <option value="center">Centre</option>
                    <option value="right">Right</option>
                  </select>
                </label>
                <label className="site-edit-field">
                  <span>Image darkening: {presentation.overlay}%</span>
                  <input
                    type="range"
                    min="60"
                    max="90"
                    step="5"
                    value={presentation.overlay}
                    onChange={(event) => onChange({ imageOverlay: Number(event.target.value) })}
                  />
                  <small>A darker image keeps the text readable.</small>
                </label>
              </>
            )}
          </div>
          <button type="button" className="site-add-button" onClick={() => onChange({ image: '' })}>
            Remove image
          </button>
        </>
      )}
    </fieldset>
  );
}
