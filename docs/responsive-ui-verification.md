# Responsive UI verification

## Administrator sign-in

The authenticator step now receives the school's light/dark theme, responsive padding, full-width fields, and a dynamic viewport minimum height. When a verified authenticator is available, its code field receives focus and scrolls into view after replacing the password form. Loading factors has an announced status. This preserves server-side MFA enforcement and does not bypass verification.

Browser tests exercise password sign-in through authenticator verification at 320×568, 320×240 (a reduced keyboard-sized viewport), 844×390, and 1440×900. Enrollment, invalid codes, backup devices, and interrupted enrollment remain covered. The reported missing field was not reproduced on the normal fresh-login fixture; the changes address focus, retained scroll position, short viewports, and the missing theme scope. Tests use synthetic accounts and mocked responses, not the administrator's private account.

## Question bank

The indicator menu previously expanded from the left edge of the last filter, beyond the Learning Hub's clipped right boundary. Descriptions were also explicitly truncated to 30 characters. The menu now opens inward on desktop and occupies normal document flow on narrow screens, with a bounded scroll area, wrapping full descriptions, visible focus, and Escape dismissal. Filters use shrinkable grid tracks. Selection, clearing, first/last options, and bounds are tested at 320, 390, 768, 1024, 1440, and 1920 CSS pixels.

REA inspected the synthetic running app through CDP. Desktop repaired-menu evidence: `ev_2e950a86e67f935c97a2749a55c5ceb58eb046952d0798cf3cb91c8d37dd394f`. Mobile viewport capture: `ev_65af4b983fc3beec01516b3b054c75274bccd4a47f308d2d06679e2bbc514924`. REA is passive; Playwright drove the interactions and assertions. Screenshot evidence is limited to the captured viewport and state.

## App-wide screens

The audit found the attendance term selector outside the viewport at 1024px. Shared filter rows now wrap at every width instead of waiting for the old mobile breakpoint. The regression suite checks control bounds across administrator, teacher, student, and accountant routes, including the website editor, at 320, 390, 768, 1024, 1280, 1440, and 1920px. It also checks short-phone menu and admission-dialog reachability. Intentional table scrolling is retained. Public school pages are checked at 320, 768, and 1440px.

The website editor also clipped its Publish button and Live site link at 320px. Its toolbar and page controls now wrap on small screens while retaining every action.

Hallmark's render sweep on the updated LMS styles and login route returned zero Floor failures and zero Reflex findings. Existing Finish notes about shared container recipes and four font weights were reviewed and retained to preserve the school's established interface. This is a responsive repair, not a visual redesign.

## Repeating the checks

Run `npm test`, `npm run build`, `npm run format:check`, and `npm run test:e2e`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to the installed Chromium browser when needed. `AOS_E2E_TEST_PORT` selects an isolated dev-server port. The new responsive suite is included in the default browser configuration. These checks emulate screen sizes in Chromium; they do not constitute physical-device or every-browser certification.

Auth reference: [Supabase listFactors](https://supabase.com/docs/reference/javascript/auth-mfa-listfactors).
