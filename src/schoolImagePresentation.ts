import type { CSSProperties } from 'react';
import type { SchoolImagePresentation } from './data';

export function imagePresentation(
  value: SchoolImagePresentation,
  defaultDisplay: 'background' | 'inline' = 'inline',
) {
  return {
    display:
      value.imageDisplay === 'background' || value.imageDisplay === 'inline'
        ? value.imageDisplay
        : defaultDisplay,
    position: ['center', 'top', 'bottom', 'left', 'right'].includes(value.imagePosition || '')
      ? value.imagePosition!
      : 'center',
    overlay: Number.isFinite(value.imageOverlay)
      ? Math.max(60, Math.min(90, value.imageOverlay!))
      : 65,
    text: ['left', 'center', 'right'].includes(value.textPosition || '')
      ? value.textPosition!
      : 'left',
  };
}

export function imagePresentationStyle(value: SchoolImagePresentation): CSSProperties {
  const presentation = imagePresentation(value);
  return {
    '--image-position': presentation.position,
    '--image-overlay': `${presentation.overlay}%`,
  } as CSSProperties;
}
