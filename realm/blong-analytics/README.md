# Analytics realm

`realm/blong-analytics` is a browser-only realm: it installs the Google Analytics 4 tag from the
browser configuration document and reports one `page_view` for each portal tab activation. It ships
one configuration model (`meta/model/analyticsConfigModel.ts`) for the Configuration page, and no
server half, no pages and no fixture.

## Include the realm

Add the child and its empty config block to the suite's browser entry, then name the mount in the
portal configuration:

```ts
// suite's index.browser.ts
async function analytics() {
    return import('@feasibleone/blong-analytics/browser.ts');
},
// ... config.default:
analytics: {},
ui: {
    portal: {
        portal: {
            mount: ['analytics.start'],
        },
    },
},
```

The mount is a `component` handler named `analytics.start`. It renders `null`, installs
`window.dataLayer` and `gtag`, appends the loader script
`https://www.googletagmanager.com/gtag/js?id=<ID>` once, and calls `gtag('config', id, {
send_page_view: false })`. Without a valid account it is inert and the portal works unchanged.

The account comes from the browser configuration channel, so the server entry must load
`@feasibleone/blong-browser/server.ts` with a `browser: {}` block. Put the account in the
deployment's rc file under `browser.config`, or set it in the portal's Configuration page once the
deployment points the store at `core.config.public` with `analytics` in `publicRealms`:

```yaml
browser:
    config:
        analytics:
            measurementId: G-XXXXXXXXXX
```

The Configuration page exposes the same key as a Measurement ID field backed by the realm's
`analyticsConfigModel`; the form validates a GA4 id (`G-…`), and the realm's `measurementIdOf`
remains the runtime guard. Clearing the field removes the stored value so the rc value returns.
`browser.config` is served by the public `browser.config.get` method and is public by contract:
never put a secret there.

## Content security policy

A deployment that serves the portal bundle must admit the tag hosts in its asset server policy
or the browser blocks the loader or the beacons. A supplied `directives` entry replaces that
directive's default list, so each one restates what it depends on:

```ts
// kustomize.deploy.assetServer
csp: {
    directives: {
        'script-src': ["'self'", "'unsafe-eval'", 'https://www.googletagmanager.com'],
        'connect-src': [
            "'self'",
            'https://www.google-analytics.com',
            'https://region1.google-analytics.com',
        ],
        'img-src': ["'self'", 'data:', 'blob:', 'https://www.google-analytics.com'],
    },
},
```

The tag loads from `googletagmanager.com` and beacons to `google-analytics.com` and
`region1.google-analytics.com`; a policy omitting either reports the beacons as violations and no
view arrives. `realm/blong-sport` carries this block in its suite configuration.

## Verify

Open the portal in a browser and check the network tab: with an account configured there is one
request to `googletagmanager.com/gtag/js?id=<ID>`, the GA4 Realtime report shows the page, and a
tab activation sends a `page_view` whose `page_title` is the tab title and whose `page_location`
is the document URL plus the tab method. With no account configured there is no request to
`googletagmanager.com` at all.

```bash
cd realm/blong-analytics
blong-dev test
blong-dev playwright
```

The realm reports the tab title and method path only. It sends no user id and no custom
dimensions. Consent for whatever a deployment's jurisdiction requires is the deployment's
responsibility.
