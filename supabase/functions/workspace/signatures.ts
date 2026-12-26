import type { State } from '../../../src/data.ts';

// Settings are included in year-end archives. Expose the images as independent,
// class-scoped records instead of sending them with the public school settings.
type Document = State & {
  settings: { reportSignatures?: { cycle?: string; images: Record<string, string> } };
};

export function readReportSignatures(document: Document): State {
  const { reportSignatures, ...settings } = document.settings;
  const classSignatures =
    reportSignatures && reportSignatures.cycle === settings.academicCycleId
      ? reportSignatures.images
      : {};
  return { ...document, settings, classSignatures };
}

export function storeReportSignatures(state: State): Document {
  const { classSignatures, ...document } = state;
  if (!classSignatures || !Object.keys(classSignatures).length) return document;
  return {
    ...document,
    settings: {
      ...state.settings,
      reportSignatures: { cycle: state.settings.academicCycleId, images: classSignatures },
    },
  };
}
