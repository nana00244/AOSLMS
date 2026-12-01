# Ayisatu Owen design system

The school website and LMS share a school-specific identity. Preserve the crest, school content and working routes when extending the interface.

## System

- Public site: school prospectus, real school photographs and clear admissions access.
- LMS: school register, practical tables, restrained controls and clear term context.
- Palette: school white (#ffffff) and royal blue (#1457c6), as requested by the owner. Navy text and overlays, pale-blue secondary surfaces and blue focus/selection states support the two school colours. Photographs remain natural beneath the adjustable text overlay.
- Dark mode: navy canvas and sheets, light text and pale-blue actions. Semantic success, warning and error colours retain their meaning.
- Public typography: Manrope headings, DM Sans body. Both are bundled locally.
- LMS typography: the same families with a fixed, compact scale suitable for working screens.

## Sources

- `src/tokens.css`: shared school colour primitives, public palette, spacing and typography. Legacy LMS forest/gold token names alias the blue palette for compatibility.
- `src/school-identity.css`: public website and content studio.
- `src/lms-identity.css`: LMS palette, dark theme and interface.
- `src/lms-learning.css`: subject directory, workbook and responsive practice screens.
- `src/base.css`: shared accessibility foundation.

## Layout

- Public content is capped at 1280px. The content editor is capped at 1100px for practical reading and editing.
- The homepage photograph sits behind editable text; an inline image is also available.
- Hero and section image settings support crop focus, text alignment and a 60–90% dark overlay.
- Use actual activity names for school item headings; keep supporting school copy editable.
- Tables and forms take priority over decorative dashboard cards.
- No decorative floating illustrations, gradients, fabricated statistics or fake testimonials.

## Controls and accessibility

- Focus rings are instant and visible. Public controls have at least 44px touch targets.
- All content remains readable on phones. The public menu exposes its expanded state.
- Reduced motion disables decorative transitions. LMS print layouts retain existing print styles.
- The editor previews the same components as the public website.

## Material

Use the school's existing photographs and uploaded originals. Prefer a landscape photograph at least 1800px wide for a hero. A clean original photograph would improve the existing story collage containing video controls; do not fabricate a replacement.
