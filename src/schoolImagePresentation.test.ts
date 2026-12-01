import { describe, expect, it } from 'vitest';
import { seed, type SchoolWebsiteContent } from './data';
import { workspaceSchema } from './validation';
import { imagePresentation, imagePresentationStyle } from './schoolImagePresentation';

describe('school background images', () => {
  it('keeps older content compatible and clamps unsafe rendering values', () => {
    expect(imagePresentation({}, 'background')).toEqual({
      display: 'background',
      position: 'center',
      overlay: 65,
      text: 'left',
    });
    expect(imagePresentation({})).toMatchObject({ display: 'inline' });
    expect(imagePresentation({ imageOverlay: 0 }).overlay).toBe(60);
    expect(imagePresentation({ imageOverlay: 100 }).overlay).toBe(90);
    expect(imagePresentation({ imageOverlay: Number.NaN }).overlay).toBe(65);
    expect(imagePresentationStyle({ imagePosition: 'top', imageOverlay: 80 })).toEqual({
      '--image-position': 'top',
      '--image-overlay': '80%',
    });
  });

  it('retains page and section settings through the server save validator', () => {
    const state = seed();
    const image = 'https://example.com/school.webp';
    const presentation = {
      imageDisplay: 'background' as const,
      imagePosition: 'right' as const,
      imageOverlay: 80,
      textPosition: 'center' as const,
    };
    const site: SchoolWebsiteContent = {
      brandName: 'School',
      brandSubtitle: '',
      logo: '',
      topLineLeft: '',
      topLineRight: '',
      footerNote: '',
      footerCopyright: '',
      lmsPath: '/',
      lmsLabel: 'LMS',
      navigation: [],
      pages: {
        home: {
          eyebrow: '',
          title: 'School',
          intro: '',
          image,
          ...presentation,
          blocks: [
            {
              id: 'story',
              kind: 'text',
              eyebrow: '',
              title: 'Story',
              body: '',
              actionLabel: '',
              actionPath: '',
              image,
              items: [],
              ...presentation,
            },
          ],
        },
      },
    };
    state.settings.publicSite = site;
    const result = workspaceSchema.parse(state).settings.publicSite as SchoolWebsiteContent;
    expect(result.pages.home).toMatchObject(presentation);
    expect(result.pages.home.blocks[0]).toMatchObject(presentation);
    for (const imageOverlay of [0, 59, 91, 65.5]) {
      state.settings.publicSite = {
        ...site,
        pages: { home: { ...site.pages.home, imageOverlay } },
      };
      expect(workspaceSchema.safeParse(state).success).toBe(false);
    }
  });
});
