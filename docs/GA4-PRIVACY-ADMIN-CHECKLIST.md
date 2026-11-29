# Analytics administration checklist — before production release

Scope: GA4 property `566179444`, web stream for `www.ivandubai.xyz`, direct Google Tag `G-7WB71D3YCJ`, and Yandex.Metrika counter `103737764`. Complete the checks in the provider interfaces and attach dated screenshots or written confirmations to the release record. Do not include account secrets.

## Google Analytics 4

- **Google Signals — confirmed OFF by Owner.** Verify in GA4: **Admin → Data collection and modification → Data collection → Google signals data collection**. Keep disabled.
- **User-provided data collection — confirmed OFF by Owner.** Verify in GA4: **Admin → Data collection and modification → Data collection → User-provided data collection**. Keep disabled.
- **Retention — release gate.** In the property, open **Admin → Data collection and modification → Data retention**. Set both **Event data** and **User data** to **2 months**; record the displayed values.
- **Automatic page views — required because this implementation uses manual page views.** Open **Admin → Data streams → Web stream → Enhanced measurement → Settings (gear) → Page views**. Disable page-view enhanced measurement (including page-load and browser-history page changes). The site sets `send_page_view: false` and emits one sanitized page view for each Astro page load/navigation, including Back/Forward.
- **Automatic event collection — required for payload control.** In the same **Enhanced measurement → Settings** panel, turn off automatic scrolls, outbound clicks, site search, video engagement, file downloads and form interactions. The site sends only the reviewed fixed CTA/contact/form event names.
- **Advertising personalization — verify disabled.** Confirm that Google Ads personalization is not enabled for this property/stream and no Ads destination is linked for this implementation. The client tag also sets `allow_google_signals: false`, `allow_ad_personalization_signals: false` and denied ad consent.
- **Tag identity.** Confirm that the direct Google Tag destination is `G-7WB71D3YCJ`; no GTM container is required or loaded by this change.

## Yandex.Metrica

- Open **Metrica → Settings → Counter settings → Webvisor** and confirm Webvisor is off.
- Open **Metrica → Settings → Data collection** (the exact section label may depend on the current UI) and confirm advanced collection of contact details / form data is off.
- Confirm no automatic clickmap, outbound-link or form-content collection is enabled. The client initializes with `webvisor: false`, `clickmap: false`, `trackLinks: false`, and sends only explicit page views and fixed safe goals.

## Release record

Record the property/counter, setting values, date, and verifier. If a setting is unavailable or its effect cannot be confirmed, keep production analytics disabled and mark release **HOLD**. Owner approval of the Privacy Policy and a separate release GO remain required.

## Privacy facts requiring confirmation before publication

- Confirm the legal identity and address of the data controller and the applicable jurisdiction. The current public site source does not state a registered controller entity or address, so the draft identifies the privacy contact without inventing these details.
- Confirm the applicable Formspree retention and deletion terms for this account and enquiry type; the draft intentionally gives no unsupported fixed number of days.
- Confirm the current Yandex.Metrica DPA and deletion period for counter `103737764`; the draft intentionally refers to the applicable agreement without asserting an unverified duration or transfer safeguard.
- Confirm that the stated two-month GA4 user and event retention is displayed for property `566179444` before enabling the production tag.
