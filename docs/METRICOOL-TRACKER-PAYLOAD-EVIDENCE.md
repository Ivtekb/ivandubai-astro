# Metricool Website Tracker payload evidence

Checked 29 November 2026 for WEBSITE-OPENSEO-STAGE-02B. The public script at `https://tracker.metricool.com/resources/be.js` was fetched for read-only inspection (379 bytes; SHA-256 `b4e62a8daa779d16b2c25d343db85f6501e334632b0eeafd7d9f5bc5b8f96367`). Its `beTracker.t()` implementation:

```js
beTracker={t:function(a){"undefined"==typeof a&&(a={}),a.u=document.location.href,a.bw=window.innerWidth,a.bh=window.innerHeight,document.referrer&&""!=document.referrer&&(a.ref=document.referrer);var b=[];for(var c in a)a.hasOwnProperty(c)&&b.push(encodeURIComponent(c)+"="+encodeURIComponent(a[c]));var d=new Image;d.src="https://tracker.metricool.com/c3po.jpg?"+b.join("&")}};
```

## Observed fields and scope

- `u`: full current page URL, including every query parameter and fragment.
- `ref`: full `document.referrer` when non-empty.
- `bw` / `bh`: viewport width and height.
- `hash`: the existing public Metricool tracker identifier supplied by the site.
- Transport: an image GET to `tracker.metricool.com/c3po.jpg`.

The script does not expose a documented argument to replace `u` or `ref`; it overwrites those values from browser state. Therefore, calling the existing API without filtering can send arbitrary query strings and external referrers. The implementation calls the official tracker with a temporary same-origin sanitized URL and sanitized internal referrer, then restores the visitor's address bar and `document.referrer` synchronously. The actual downloaded tracker was executed against a synthetic browser context with the image request intercepted in memory: the captured query keys were `hash`, `u`, `bw`, `bh`, and `ref`; `u` retained only the path and allowlisted UTM values; `ref` contained only a clean same-site path. Synthetic `success=true` and `email` query values were absent. No request was sent to Metricool during this check.

## Effect and alternatives

Normal page views, viewport measurement, tracker ID and approved UTM attribution remain. Metricool no longer receives arbitrary query values, fragments, or external referrer details; external campaign attribution remains available through validated `utm_source`, `utm_medium`, `utm_campaign` and `utm_content`. This reduces Metricool's raw-referrer detail while preserving its page-view function. Google Analytics and Yandex.Metrica receive the fixed reviewed interaction events; the official Metricool Website Tracker remains page-view-only.

Alternatives are: use a first-party server-side relay that validates and forwards a reduced payload (requires backend work and operational cost); replace/maintain a custom Metricool-compatible client (would no longer be the official tracker and its endpoint contract may change); or disable Metricool (would remove the already approved integration). The selected temporary same-origin context keeps the official tracker and avoids new services or dependencies. The implementation falls back to skipping the Metricool hit if the browser refuses the temporary same-origin history/referrer override, so it never sends an unfiltered URL.
