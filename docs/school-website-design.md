# School website backgrounds and identity

## Editing

Sign in as an administrator, open **Public website**, select **Home**, then select **Edit page hero**. Upload a photo under **Page hero image or video**, or reuse a photo under **Page background and image**. Choose **Background behind text**, crop focus, text position and image darkening. The canvas shows the result immediately. Select **Publish** when ready.

Content sections have the same image-presentation controls. The existing visual builder retains its draft recovery, undo/redo, page management, typography, draggable elements, resizable media, videos and carousels. Videos retain their normal playable presentation. Removing an image reference does not delete a shared storage asset.

## Compatibility and release

The optional fields are imageDisplay, imagePosition, imageOverlay and textPosition. Existing homepage photos default to background presentation; other images default to inline. The server validator accepts image darkening from 60–90%. No database migration is required.

Deploy the frontend and workspace Edge Function together: an older server validator strips the new fields from published content. The release retains the current GitHub branch's offline storage, curriculum, learning and website-builder features. No production school content is changed by deploying the code.

## Design and evidence

REA inspected the local school website's DOM and accessibility structure. Hallmark guided the real-photo prospectus, forest-green/cream/gold palette, matching LMS register and subject workbook. Public image controls use the same canvas as the live website. Light/dark LMS styling includes responsive practice questions with topics below the question on phones.

The initial working folder was older than the existing .github-sync checkout. Design changes were integrated into that current checkout rather than replacing newer application code. See design.md for the shared design system.

## Verification

- Production build and TypeScript checks.
- 222 unit tests passed, 2 skipped, including validator round trips for background settings.
- Browser coverage for photo upload, crop, overlay, alignment, live preview, draft reload, publication, mobile rendering, inline mode and removal in tests/websiteBuilder.spec.ts.
- Existing builder and Learning Hub workflow tests run against the integrated checkout; requests use fixtures, with no production content writes.
