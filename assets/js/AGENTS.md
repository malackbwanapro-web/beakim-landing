# Beakim Landing - Client Scripts Domain (`assets/js/`)

## 1. Purpose & Ownership
- **Scope:** Public client-side JavaScript for interactive UI widgets, dynamic stay pricing computation, gallery lightboxes, WhatsApp inquiry formatting, subtle luxury scroll reveal animations, and background sync to Beakim CRM.
- **Key Modules Owned:**
  - `main.js`: Main client orchestrator, booking form serialization, date pickers, luxury range calendar popover (`BeakimDateRangePicker` portaled to `document.body` on mobile to avoid ancestor `backdrop-blur` containing block bugs, decomposed into SRP sub-renderers `buildStatusGuidanceHtml`, `buildCalendarPresetsHtml`, `buildCalendarMonthNavHtml`, `buildCalendarDaysGridHtml`, `buildCalendarDayCellHtml` returning accessible `<button>` tags with full WCAG `aria-label` and `aria-pressed`), honeypot extraction, WhatsApp URL generation, review modal, pure `calculateReservationTotals` engine, pure date predicates (`isPastDate`, `isInvalidDateRange`, `isDateBetween`, `formatTwoDigitNumber`), passive scroll reveal engine (`initializeScrollRevealEngine`), non-blocking CRM boundary adapter (`CrmSyncService`), storage adapter (`SafeStorageService`), and communication gateway (`CommunicationService`).
  - `catalog.js`: Single Source of Truth for verified property offerings, nightly/monthly rates, conference packages, room amenities, `BEAKIM_POLICIES` (50% deposit, cancellation tiers, 8AM–8PM desk hours with 24/7 dispatch), and authoritative 76-unit portfolio inventory (Darad: 45, Darling: 16, Apartments: 12 [Under Renovation], Tower: 3 [2-Bedroom, KSh 2,500/night, 4 guests max, 0 pools]).
- **Boundaries & Invariants:**
  - **Subtle Luxury Motion & Zero-LCP Invariant:**
    - `initializeScrollRevealEngine()` handles below-the-fold content reveal progressively. It checks `window.matchMedia("(prefers-reduced-motion: reduce)")` and aborts immediately if reduced motion is preferred.
    - Uses a lightweight `IntersectionObserver` with `threshold: 0.1` and `rootMargin: "0px 0px -40px 0px"`.
    - Once an element intersects, `.is-revealed` is added and `observer.unobserve(entry.target)` is invoked immediately to prevent ongoing CPU/memory consumption.
    - Never applied to above-the-fold hero elements, guaranteeing zero delay to Largest Contentful Paint (LCP).
    - `initializeFaqExclusiveAccordion()` provides smooth, mutually exclusive accordion drawer behavior across all `<details name="faq-...">` groups (`index.html`, `beakim-darad.html`, `beakim-apartments.html`): the first FAQ item starts `open`, and clicking another question smoothly slides the previously open answer closed (`280ms cubic-bezier(0.22, 1, 0.36, 1)`) while sliding the clicked answer open in lockstep (respecting `prefers-reduced-motion: reduce`).
  - **Dynamic Ancillary Pricing & Add-On Eligibility:** Breakfast rates are property-sensitive and resolved via `resolveBreakfastRate(propertyIdentifier)`: KSh 500 / person / day at Beakim Darad, KSh 1,000 / person / day at Diani Darling Cottages, and KSh 0 (self-catering / not offered) at Tower Cottages and Beakim Apartments. `syncBreakfastAddonCard(propertyValue)` targets `#addon-breakfast-price-badge` and `#addon-breakfast-description` to dynamically render `+KSh 1,000 / person / day` (verandah delivery) for Diani Darling or `+KSh 500 / person / day` (poolside dining) for Beakim Darad, and `handleDateOrAddonChange()` updates `#summary-breakfast-label` to display the active per-person daily rate in the live stay summary. When Tower Cottages is selected, it completely hides `#addon-card-breakfast`, unchecks and disables `#addon-breakfast`, hides the entire preferences step (`#booking-step-preferences`), and dynamically renumbers `#booking-step-guest-badge` to Step 2 for a frictionless 2-step journey (*1. Residence & Dates* → *2. Guest Information*). Switching back to Darad or Darling restores Step 2, re-enables breakfast options, updates pricing badges, and sets the guest step badge back to 3.
  - **Truthful Network & Intake Delivery:** `CrmSyncService.sendInquiry` executes asynchronously with an AbortController timeout (`APP_CONFIG.CRM.SYNC_TIMEOUT_MS: 4500`). Network delays, cold starts, or offline states must NEVER mislead the visitor with a false confirmation receipt: client preserves draft details in `localStorage` via `SafeStorageService`, renders `renderInquiryNetworkFailure` with an instant retry button, direct telephone access, and seamless pre-filled WhatsApp handoff.
  - **No Magic Numbers:** Centralized configurations are strictly frozen under `APP_CONFIG` (`CONTACT`, `SOCIAL`, `RATES`, `CRM`, `UI`, `TIME`, `DEFAULTS`, `CALENDAR`). Official social channels (Instagram, Facebook, X, TikTok, YouTube) are centrally configured in `APP_CONFIG.SOCIAL`. Calendar timing and labels are in `APP_CONFIG.CALENDAR`. Conference packages and direct desk reception lines are referenced strictly from `BEAKIM_CATALOG` in `catalog.js`.
  - **CommonJS Test Compatibility:** All pure functions and boundary services are exported conditionally at the bottom of `main.js` for zero-dependency Node.js unit tests (39 automated assertions in `test/clean_code.test.js`).
  - **Unit Capacity & Multi-Unit Booking Protocol:**
    - Single-unit capacities are strictly enforced in `catalog.js` and `validateBookingFormData`: All standard/superior rooms and ensuite/deluxe studios feature 1 bed (max 2 guests); Garden View Cottage features 1 King Bed (max 2 adults + 1 child, 3 total guests); Tower Cottages 2-Bedroom features 2 Queen beds (max 4 guests).
    - If selected party size exceeds single-unit capacity, `handleDateOrAddonChange()` and `triggerLiveAvailabilityCheck()` immediately show `#booking-units-wrapper` with dynamic guidance text and render `renderAvailabilityCapacityWarning(...)` instead of false availability pre-approval.
    - Capacity warning displays bed type, party size vs capacity, minimum units required (`Math.ceil(totalGuests / maxGuests)`), a 1-click button to select the required units (calling `setBookingUnitsCount(units)`), and cross-sells Tower Cottages 2-Bedroom for parties $\le 4$.
    - `calculateReservationTotals` scales `baseCost = singleUnitCost * unitsCount`, updating live price summaries, review dialog breakdown (`${unitsCount} × ${unitName}`), CRM intake payload (`estimatedTotal` and `unitsCount`), and WhatsApp inquiry copy itemization (`(${unitsCount} Units)`).
  - **Calendar Scroll-Lock & Resize Architecture:**
    - `BeakimDateRangePicker` manages a dedicated `syncScrollLock(isMobile)` and `reposition()` lifecycle on window resize. It eliminates duplicate reference-counted scroll locks, preserves date-selection steps, retains focus on month navigation buttons (`#cal-prev-month-btn`, `#cal-next-month-btn`), and guarantees that `close()`, backdrop click, or `Escape` cleanly unlocks `document.body.style.overflow`.
  - **Truthful Availability Copy:**
    - Pre-approval availability badge renders `"• ${unitsCount} units selected for ${totalGuests} guests — subject to confirmation"` before booking creation, never claiming units are "reserved" prematurely. Detail-page step headers state `"Guest Information & Direct Reservation Request"` with zero occurrences of "Direct Lock".

---

## 2. Local Contracts & Rules
- **CRM Sync Protocol:** Submissions POST to `getCrmPublicEndpoint()`, resolving `http://localhost:3005/api/public/inquiries` in local development and `https://crm.beakimhospitalitygroup.co.ke/api/public/inquiries` in production. Supports automatic test/demo tagging via URL search parameter `?demo=true` or `?test=true` (payload `isTest: true`) with subtle floating status banner.
- **Frictionless Zero-Leak Booking Intake & Live Availability:**
  - `triggerLiveAvailabilityCheck()`: Real-time debounced date availability checking via `CrmSyncService.checkAvailability({ propertyId, checkInDate, checkOutDate })`, rendering dynamic status badges (`Available`, `High Demand / Limited`, `Sold Out`) in `#availability-status-container`.
  - Preferred Contact Channel selector (`WhatsApp / Text`, `Phone Call`, `Email`) captured in `extractBookingFormData()` and sent to CRM as `preferredContactMethod`.
  - 2-Stage Confirmation Modal: Stage 1 displays summary with `"✓ Confirm & Submit Reservation Inquiry"`. Stage 2 displays an on-site luxury receipt with verified Reference ID (`#INQ-...`), guaranteed 15–30 min response time SLA, and an *optional* WhatsApp helper button that never blocks submission or requires external apps. Both stages use a 3-zone viewport-safe flex container (`max-h-[90vh] flex flex-col`) with a pinned top header (and high-contrast circular `×` close button), scrollable middle body, pinned bottom action footer, and background page scroll lock managed by `PageScrollLock` with reference counting (`lock()`, `unlock()`, `reset()`).
  - **Intake Honesty (Zero False Confirmation):** On network failure, offline state, or server error, `confirmAndSubmitInquiry` NEVER displays a false confirmation receipt. Instead, it renders `renderInquiryNetworkFailure` providing transparent error messaging, an instant retry button (`Retry Reservation Submission`), direct call assistance, and pre-formatted WhatsApp direct fallback with client inquiry details intact (A204).
- **Anti-Spam:** Honeypot field (`website_hp`) must be submitted alongside form values.
- **2-Column Reservation Command Center & Progressive Disclosure:** Interactive residence cards (`.residence-card`), curated stay preferences (early SGR bag drop, self-catering kitchen setup, ground-floor preference), dynamic 5-tier room category sub-selector for Beakim Darad (`selectDaradRoomTier()`, `toggleDaradRoomSelector()`, `syncDaradRoomTiersStyling()`, `#darad-room-selector-container`), and authentic property-sensitive breakfast add-on (KSh 500 at Darad, KSh 1,000 at Darling) with real-time live price recalculation decomposed into SRP sub-handlers (`selectResidenceCard()`, `syncPropertyDropdown()`, `syncResidenceCardsStyling()`, `syncBreakfastAddonCard()`, `handleDateOrAddonChange()`). Deployed site-wide across `index.html`, `tower-cottages.html`, `diani-darling.html`, and `beakim-darad.html` with property-specific tailoring.
- **Reception Desk Direct Lines:** Beakim Darad Reception & Main Office: `+254 750 864 119` (`0750 864 119`); Beakim Apartments: `+254 750 864 119` (`0750 864 119`); Diani Darling Reception: `+254 119 237 439` (`0119 237 439`); Tower Cottages (call + WhatsApp): `+254 750 864 119` (updated 5 Nov 2026). The retired `+254 746 938 529` line no longer appears on any page; Insights, 404, Privacy, SEO matrix and admincrm all use `+254 750 864 119`.
- **Ergonomics & A11y:** Full keyboard navigation support for residence radio cards via `handleResidenceCardKeydown()` (`Enter` and `Space`), and async submission locking on `#booking-submit-btn` with `aria-busy="true"` and `active:scale-[0.98]` tactile press feedback.

---

## 3. Work Guidance & Verification
- **Unit Tests:** `node test/clean_code.test.js`

---

## 4. Child Docs Index
*(Leaf directory — no further child domains)*

## Mobile review candidate — 2026-11-02
Mobile 2.2.4: all programmatic scrolling uses scrollToPageTarget and respects reduced motion. resolveLocalAnchor must preserve cross-page/query/modified-click navigation. Legacy booking hashes resolve to booking-entry (form column including mode tabs). initializeMobileChromeClearance measures header/dock with ResizeObserver; never double-add safe-area padding. Booking/pricing/CRM contracts unchanged.

Calendar modal mode now uses isCalendarModalViewport: width < 640px OR height < 600px. This keeps the date selector visible after landscape rotation; reposition still preserves selection and avoids duplicate scroll locks. Navigation helpers do not auto-focus any form field.
Header/dock heights are refreshed synchronously before anchor scrolling as well as on ResizeObserver, so closing the expanded mobile menu cannot leave a stale header offset. Skip-to-main-content clicks retain native focus navigation.

Incoming deep links settle with auto scrolling, including one correction after document.fonts.ready. Pointer/touch/wheel/key interaction cancels the correction. Click-based scrolling still uses the shared motion-aware helper; do not reintroduce global CSS smooth scrolling or font swaps can leave stale deep-link offsets.

## Approved corrective patch — 5 November 2026
WhatsApp routes by current URL page, not selected residence: home/Tower/Darad/general pages use homepage office 254750864119; Diani Darling uses 254119237439. resolveWhatsAppPhone handles clean/.html/trailing-slash paths. Static anchors and initialization follow this policy; saved inquiry links are rebuilt with their message preserved. Telephone routing remains independent. Homepage benefits use resolveBookingBenefits/syncBookingBenefits and the catalog; Tower must not promise a pool or breakfast. Response copy is typical during 8AM–8PM EAT desk hours, not an unconditional guarantee.

## Public themes — 5 November 2026
theme.js owns only data-theme, toggle accessibility, theme-color metadata and the beakim-theme storage key. It never rewrites form DOM or booking values. Early HTML bootstrap sets the preference before CSS; dark is the default if storage is absent/blocked. Dynamic main.js UI uses semantic colors. Lightboxes retain theme-photo dark context.

- theme.js: public appearance controller; owns the beakim-theme preference and accessible switch only.

## Pesapal Online Checkout & 50% vs 100% Toggle — 23 November 2026
Integrated official Pesapal v3 gateway directly into the public booking engine across all 5 properties:
- `calculateReservationTotals` computes `depositDue` (50%), `formattedDepositDue`, `balanceDue` (50%), and `formattedBalanceDue`.
- `extractBookingFormData` extracts `paymentMethodPreference` (`'pesapal'` vs `'inquiry'`) and `paymentAmountOption` (`'DEPOSIT_50'` vs `'FULL_100'`).
- `handlePaymentPreferenceChange()` toggles `#pesapal-amount-toggle-wrapper` and synchronizes border styling.
- `handleDateOrAddonChange()` dynamically updates `#pesapal-deposit-amount-badge`, `#pesapal-full-amount-badge`, `#summary-due-today-row` (label, amount, balance), and the responsive submit CTA text (`#booking-submit-btn-text`).
- `renderInquiryCostBreakdown` displays the exact deposit breakdown and check-in balance.
- `showInquiryReviewModal` provides an interactive 50% vs 100% toggle inside the modal, switching between `confirmAndInitiatePesapalCheckout()` and `confirmAndSubmitInquiry()`.
- `confirmAndInitiatePesapalCheckout()` calls `CrmSyncService.initiateInstantCheckout` (`action: 'instant-checkout'`), sets busy spinner state, and redirects the guest to Pesapal hosted checkout with fallback to `renderInquiryNetworkFailure` on network exception.
- `renderInquirySuccessReceipt` includes a secondary instant pay action (`initiateInstantCheckoutFromReceipt`) for guests who submitted an inquiry and decide to pay online immediately.

## Clean Code Refactoring Pass — 1 December 2026
- Centralized payment literals (`METHODS`, `OPTIONS`, `DEPOSIT_RATIO`, `CHECKOUT_TIMEOUT_MS`, `RETRY_DELAY_MS`) under frozen `APP_CONFIG.PAYMENT`.
- Extracted pure predicates `isPesapalPaymentSelected(summary)` and `isFullPaymentSelected(summary)` and removed identical-branch ternary in `renderInquiryCostBreakdown`.
- Decomposed `handleDateOrAddonChange` into `syncBreakfastSummaryRow(totals)` and `syncPesapalSummaryPanel(totals)`, and decomposed `showInquiryReviewModal` into `renderModalPaymentToggle` and `renderModalActionFooter`.
- Replaced inline `style.cssText` in `initializeDemoModeBanner()` with Tailwind utility classes.

## Smart Header Mobile Scroll — 16 December 2026
- `initializeSmartHeader()` blurs non-input header controls on downward scroll and guards against bottom-of-page rubber-band overscroll so the mobile header hides and reappears cleanly.
