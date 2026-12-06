# Certificate studio

The Certificates page has an embedded library of twelve original designs, category/search filters, a live editor, issued awards and a read-only recipient view. Templates, colours, wording, dates and signatories are editable. Changing a template preserves the selected recipient and edited wording. Award recipients and issuer identity remain fixed after issuance.

Teachers award students in their assigned classes and edit their own student awards. Administrators award students or active teacher accounts. Student awards appear under the student portal's Certificates page; teacher awards appear under Certificates → My awards. Existing certificates remain readable and printable with a fallback design.

Awards store their design, school identity and recipient-name snapshot in the existing certificate collection. Saving uses the application's durable queue; portal availability follows successful cloud synchronization. Failed local saves retain the editor. No database migration is required, but deploy the `workspace` Edge Function before publishing the frontend because it shares the updated validation and authorization code.

## Design provenance

REA inspected the public [Template.net certificate gallery](https://www.template.net/certificates) through a passive browser observation. Hallmark guided the gallery/editor layout within the existing school design system. The reference informed broad browsing patterns, not the artwork or implementation.

[Template.net's usage terms](https://www.template.net/usage-terms), reviewed December 5, 2026, restrict redistribution and competing template libraries. No Template.net artwork, templates, proprietary source or assets are bundled. All twelve designs are original HTML/CSS compositions using the existing school crest, bundled fonts and Lucide icons.

## Verification

`src/certificateDomain.test.ts` checks validation, legacy compatibility, issuer/recipient integrity and role isolation. `tests/certificates.spec.ts` exercises awarding, editing, portal visibility, preserved wording on template changes, responsive layouts and single-page landscape PDF output. The same document renderer powers template previews, the editor, awarded certificates and printing.

Hallmark's static/render sweep found no Floor failures. Its retained-shell findings are documented in `src/certificate.css`: the two-line account button and collapsed offline-status disclosure are outside the certificate redesign. Browser tests cover the authenticated interactive flows; Hallmark renders a script-free snapshot of the mocked authenticated gallery. Certificate paper remains light in both application themes.
