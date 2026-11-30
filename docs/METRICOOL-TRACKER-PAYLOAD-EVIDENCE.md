# Metricool Website Tracker payload evidence

Evidence checked 29 November 2026 for WEBSITE-OPENSEO-STAGE-02B. Git history records the previously inspected public Metricool tracker script at **379 bytes**, SHA-256 **`b4e62a8daa779d16b2c25d343db85f6501e334632b0eeafd7d9f5bc5b8f96367`**. Its inspected `beTracker.t()` implementation was:

```js
beTracker={t:function(a){"undefined"==typeof a&&(a={}),a.u=document.location.href,a.bw=window.innerWidth,a.bh=window.innerHeight,document.referrer&&""!=document.referrer&&(a.ref=document.referrer);var b=[];for(var c in a)a.hasOwnProperty(c)&&b.push(encodeURIComponent(c)+"="+encodeURIComponent(a[c]));var d=new Image;d.src="https://tracker.metricool.com/c3po.jpg?"+b.join("&")}};
```

## Sanitized payload behavior

The official tracker remains in use. Before invoking it, `emitMetricoolPageView()` temporarily supplies a sanitized page URL and referrer, calls the tracker, and restores the browser URL and referrer immediately afterward. The function skips the hit when the page URL is unsafe or the temporary override fails.

- `u` contains the same-site page path and only validated `utm_source`, `utm_medium`, `utm_campaign` and `utm_content` values. Arbitrary query parameters and fragments are excluded.
- Same-site `ref` may retain a safe local path plus validated UTM values; it excludes arbitrary query parameters and fragments.
- External `ref` is retained as the HTTPS origin only for the confirmed source allowlist (including search, AI and social channels). Paths, query strings and fragments are removed. Identifying, insecure, or unrecognized referrers are discarded.
- `bw`, `bh` and the existing public `hash` remain part of the tracker request.
- The official Website Tracker remains page-view-only; form contents, CTA details and arbitrary link text are not passed to it.

The regression tests in `tests/analytics-privacy.test.mjs` exercise the actual tracker wrapper with a synthetic tracker callback. They verify sanitized same-site attribution, safe external-origin attribution (including `https://claude.ai/` from a synthetic deep URL), removal of email and success parameters, restoration of the visitor's original URL/referrer, and skipping unsafe paths.

An isolated headless browser run on 30 November 2026 mapped `www.ivandubai.xyz` to a local preview through a localhost-only proxy while leaving `IS_PUBLIC_HOST` unchanged. The Metricool script response used a local fixture matching the previously inspected `beTracker.t()` behavior; the resulting beacon was intercepted and blocked before egress. The observed synthetic payload retained `utm_source=claude.ai`, `utm_medium=social`, `utm_campaign=synthetic_campaign`, `utm_content=lead_form`, and `ref=https://claude.ai/`, while the `email` query and fragment were absent. The browser test also observed no analytics requests before a choice, none after rejection, the expected three provider scripts and a Metricool beacon after consent (all intercepted), three page-view events for initial load, SPA navigation and Back, and no additional provider requests after withdrawal and reload. Formspree remained rendered and enabled; no form was submitted. No request was sent to Metricool or production analytics.

## Scope and measurement effect

Page views, viewport dimensions, tracker ID, approved UTM attribution, and safe external referrer origins are retained. Metricool no longer receives full external referrer paths, query strings or fragments, nor arbitrary page query values. This reduces referrer detail while preserving channel-level attribution. The rest of the official Tracker behavior is unchanged.

Alternative approaches such as a first-party relay or replacing the official Tracker would add a backend or require maintaining an undocumented endpoint contract. They are not part of this approved change.
