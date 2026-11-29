# Ideastone website review

29 November 2026 · Local build for owner review

The homepage opens with **Software, AI & hardware** and four animated capability links. The 3D scenes show an order advancing through software, a request routed to apps and voice, a point-of-sale receipt printer with a firmware board, and a printer building a prototype layer by layer. The homepage models are built in code. Static diagrams remain available as a fallback and in the scroll chapters.

Desktop scroll changes the illustration in a sticky window. Mobile and reduced-motion layouts place each illustration with its chapter. The full AI voice demo lives on its own service page, with play, direct selection and skip controls. The industry workflow uses blue, amber, teal and lavender diamonds for the four steps. Supporting browsers animate navigation between local pages.

What we do includes three service-group shortcuts and staggered service cards. A shared icon moves from the selected card to the detail heading. Page switches use a short in-place fade and the header stays stationary. The browser-tab icon uses the orange diamond from the supplied logo. The cookie notice remembers the visitor’s choice for up to 180 days.

The site now has 24 pages, including dedicated descriptions and enquiry forms for AI-driven software, AI automation, AI-enabled apps, AI voice call automation, Custom firmware, 3D printing, POS hardware & terminals, Thermal receipt printers. The 3D printing form prompts for dimensions, materials, quantity and timing without adding required fields. All enquiries use the existing persistent SQLite store and notification queue.

| Verification | Result |
| --- | --- |
| Build | Passed |
| Backend, storage and operations checks | 13 passed |
| Dependency audit | No reported vulnerabilities |
| Browser and viewport checks | 432 passed across 24 routes, nine widths from 320 to 1920 px and two browser engines |
| Browser engines | chromium 159.0.8154.6, webkit 27.2 |
| Motion | Four homepage 3D loops and their keyboard controls, forward and reverse chapter scroll, the sticky window, mobile and reduced-motion alternatives, the coloured industry steps, and voice demo controls checked in Chromium and WebKit. Cross-page transitions were checked separately in Chromium. |
| Enquiry flows | Four general desktop and mobile flow and retry tests passed. Earlier checks saved eight individual service submissions with the correct service and originating page. |
| Accessibility | 32 automated WCAG A/AA scans reported zero findings for the checked views |
| JavaScript runtime errors | None reported in the successful browser run |
| Optional measurement | Nine website event hooks verified with consent |
| Cookies and service navigation | Chromium and WebKit captured the icon on both sides of the service transition. Cookie checks covered expiry, reload persistence, migration of existing choices, HTTPS attributes and revocation across tabs. |
| Page stability | Checked 24 top-level page switches at desktop and mobile widths. The page snapshots had no translation, the header stayed in place, and the browser Back action restored the previous scroll position. |

The measured mobile scenario used a 390px viewport, 150ms latency, 1.6Mbps download, 4× CPU slowdown and reduced motion. One local run recorded first content and the largest measured element at 1.38s, with about 333 KiB transferred. The build contains about 82.51 kB of gzip-compressed JavaScript and 16.20 kB of gzip-compressed CSS. The separate 3D renderer adds about 143.82 kB gzip when the homepage tiles enter view with animation enabled. A test confirmed that the renderer stops offscreen and that the static fallback works without WebGL. These are local measurements.

## Design and motion references

Damir Sokolovsky’s Unslop skill at revision `620163e` guided the visual review. The redesign moves colour into the drawings and industry steps, uses examples tied to Ideastone’s offerings, and uses motion to show specific actions. [Unslop](https://github.com/heydamir/unslop)

The local Firecrawl checkout at `db55e2d` supplied its Playwright renderer. The five additional reference pages each returned HTTP 200. Iventions informed the scene-to-section handoff and Apple informed the pacing of the product content. Lusion and Bruno Simon were references for depth and responsiveness. Uncommon was a reference for cinematic section changes. [Iventions](https://iventions.com/), [Apple](https://www.apple.com/iphone/), [Lusion](https://lusion.co/), [Bruno Simon](https://bruno-simon.com/), [Uncommon](https://www.uncommon.nl/)

The earlier review of Terminal Industries showed a narrow opening grow into a full-width scene, then hand off to the next section. The Ideastone story uses its own waveform, booking and summary visuals built with CSS and React. [Terminal Industries](https://terminal-industries.com/)

## Review and launch

- The preview is served locally. Public deployment is pending.
- The AI voice workflow is labelled illustrative. It does not place calls or connect to a live calendar or CRM.
- SMTP sender configuration and real delivery tests are pending. The website saves enquiries and queues its notifications.
- Confirm deployment hosting, the lead owner and the final privacy/retention process before launch. Verified company proof, testimonials, biographies, office address and social profiles can be added when supplied.
- Coverage uses Chromium and WebKit. The Playwright Firefox build failed to start because it could not find its temporary profile. Edge, physical phones, assistive technology, live mail and Docker deployment are unverified.

The service navigation recording, 3D recording, full scroll recording, preview screenshots, raw browser and service checks, and mobile performance sample accompany this report. The source README includes setup, deployment, and lead recovery instructions. Browser tests use a temporary database and simulated contact details.
