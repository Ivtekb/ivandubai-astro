# Analytics release checklist

Scope: GA4 property `566179444`, direct Google Tag `G-7WB71D3YCJ`, and Yandex.Metrica counter `103737764`. Values below are Owner-confirmed administrative settings as of 29 November 2026. No credentials or account secrets are recorded here.

## Owner-confirmed administrative settings

### Google Analytics 4

- Event data retention: **2 months**.
- User data retention: **2 months**.
- Reset on new activity: **OFF**.
- Enhanced Measurement: **OFF**. This includes automatic page views and other Enhanced Measurement events; the site uses explicit sanitized page views and fixed reviewed events after consent.
- Google Signals: **OFF**.
- User-provided data collection: **OFF**.
- Ads personalization: **0 regions**.
- Google Ads links: **0**.
- Tag route: direct Google Tag destination `G-7WB71D3YCJ`; GTM is not used.

Interface reference for a future recheck: **GA4 → Admin → Data collection and modification → Data retention** for both retention settings; **GA4 → Admin → Data streams → Web stream → Enhanced measurement**; **GA4 → Admin → Data collection and modification → Data collection** for Google Signals and user-provided data; advertising settings and product links in the property Admin area.

### Yandex.Metrica

- Webvisor: **OFF**.
- Scroll map and form analytics: **OFF**.
- Form-field content recording: **OFF**.
- Automatic goals: **OFF**.
- Client options: `webvisor: false`, `clickmap: false`, `trackLinks: false`.

## Checks still required after an approved production release

- Inspect browser network traffic on the deployed public site to confirm zero requests before consent, zero after rejection, consent-gated requests after acceptance, safe payloads, and cessation after completed withdrawal.
- Confirm live page-view counts and behavior through initial load, Astro navigation, and Back/Forward without sending synthetic test data to the production property or counter.
- Record the deployment SHA, test date, observer, and evidence location in the release record.

These production network checks have **not been performed** because production release has not been authorized. Preview-host analytics requests are intentionally absent because the implementation is restricted by `IS_PUBLIC_HOST` to the public site host.

## Review disposition

- N4, N6 and D1: **DEFERRED**.
- D2: **FIXED** in the current technical change; safe context is checked before GA4 loads, with a regression test for a later safe SPA navigation.
- D3: **ACCEPTED LIMITATION**.
- D4: **DOCUMENTED COMPARABILITY GAP**.

The final Privacy Policy copy is Owner-approved in the implementation instruction. Independent Claude acceptance of the final HEAD and a separate Owner release GO remain gates for merge and deployment.
