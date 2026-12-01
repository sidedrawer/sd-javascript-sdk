# SideDrawer JavaScript SDK

SDK for the SideDrawer API

## Installation

To install the SDK, use:

```bash
npm install -S @sidedrawer/sdk
```

## Requirements

- **Node.js 18+** (native `fetch` for the HTTP layer)
- Modern browsers with native `fetch` and `XMLHttpRequest` (upload progress)

No consumer code changes are required when upgrading from 0.0.x to 0.1.0.

## Example

Import SDK

```javascript
import { SideDrawer } from "@sidedrawer/sdk";
```

```javascript
const { SideDrawer } = require("@sidedrawer/sdk");
```

```html
<script type="text/javascript" src="/dist/index.browser.js"></script>
```

Create an instance of the SDK:

```javascript
const sd = new SideDrawer({
    accessToken: '...'
}); // you can target a different environment, using { baseUrl: 'https://...' }
```

### Environments

The SDK has no environment names: pass the hosts of the environment you target.
Without any host, everything goes to production (`https://api.sidedrawer.com`).

| Option | Used for | Default |
|--------|----------|---------|
| `baseUrl` | Gateway API: records, finalize of uploads, downloads, smart-form uploads | `https://api.sidedrawer.com` |
| `blocksBaseUrl` | File block uploads of `files.upload()` (blocks-gateway) | `baseUrl` |

```javascript
// Example: DEV (hosts to be confirmed per environment)
const sd = new SideDrawer({
    accessToken: '...',
    baseUrl: 'https://api-dev.sidedrawerdev.com',
    blocksBaseUrl: 'https://blocks-gateway-api-dev.sidedrawerdev.com',
});
```

### Token refresh

The SDK does not handle authentication. When your access token rotates, push the new one:

```javascript
sd.context.refresh({ accessToken: newAccessToken });
```

`refresh()` merges over the current configuration, so the hosts are kept, and the new token is
used by every later request, including the remaining blocks and the finalize call of an upload
that is already running. Pass a field explicitly as `undefined` to reset it to its default
(for example `refresh({ blocksBaseUrl: undefined })`).

> Behavior change: before `blocksBaseUrl` existed, `refresh(config)` merged only with the defaults,
> so `refresh({ accessToken })` reset `baseUrl` to production.

### Bundlers and service workers

- `import` from a bundler (Vite, WXT, webpack, esbuild) resolves the ESM build `dist/index.esm.js`.
  It has no `process` references and bundles its own `rxjs`, so it never patches the `rxjs` of your app.
- Node resolves the CommonJS build `dist/index.js`; `<script>` tags use the UMD build `dist/index.browser.js`.
- The upload works in an MV3 service worker (no `window`, `document` or `XMLHttpRequest`).
  Without `XMLHttpRequest`, upload progress is reported per completed block instead of per byte.
  `npm run test:worker` checks the built bundles in a service-worker-like context.

Then you can use the different modules to communicate with our APIs. Examples:

Search Records

```javascript
const sd = new SideDrawer({
    accessToken: '...'
});

const records = await sd.records.search({
    sidedrawerId: '...',
    displayInactive: false,
    locale: 'en-US'
});
```

Upload File to Record

```typescript
const sd = new SideDrawer({
    accessToken: '...'
});

const controller = new AbortController();
const file = document.querySelector('#file-input').files[0];

const progressSubscriber$ = new rxjs.Subject<number>();

progressSubscriber$.subscribe((progressPercentage: number) => {
    console.log(`Upload progress: ${progressPercentage}`);
});

await sd.files.upload({
  // params
  sidedrawerId: "...",
  recordId: "...",
  file, // Blob or ArrayBuffer
  fileName: "...",
  uploadTitle: "...",
  fileType: "...",
  fileExtension: "..",
  metadata: {
    testKey: "test value",
  },
  externalKeys: [
    { key: "test", value: "test" }
  ],
  progressSubscriber$,
  // options
  signal: controller.signal,
  maxRetries: 2,
  maxConcurrency: 4,
});
```

Upload File to a Smart Forms Request

```typescript
const sd = new SideDrawer({
    accessToken: '...'
});

const controller = new AbortController();
const file = document.querySelector('#file-input').files[0];

const progressSubscriber$ = new rxjs.Subject<number>();

progressSubscriber$.subscribe((progressPercentage: number) => {
    console.log(`Upload progress: ${progressPercentage}`);
});

// Smart Form item upload (new endpoints). recordId is optional — when set it
// is only forwarded on finalize; blocks always use the SFR upload API.
await sd.files.uploadToSmartFormRequest({
  smartFormId: "...",
  smartFormRequestId: "...",
  smartFormItemId: "...",
  // recordId: "...", // optional
  file,
  fileName: "...",
  uploadTitle: "...",
  fileType: "document",
  fileExtension: "pdf",
  progressSubscriber$,
  signal: controller.signal,
  maxRetries: 2,
  maxConcurrency: 4,
});

// Legacy sidedrawer-scoped path (no smartFormId) — recordId required for blocks
await sd.files.uploadToSmartFormRequest({
  sidedrawerId: "...",
  smartFormRequestId: "...",
  smartFormItemId: "...",
  recordId: "...",
  file,
  fileName: "...",
  uploadTitle: "...",
  fileType: "document",
});
```

Download File from a Record

Browser:

```typescript
const file: Blob = await sd.files.download({
    sidedrawerId: "...",
    recordId: "...",
    fileNameWithExtension: "...",
});

const file: Blob = await sd.files.download({
    sidedrawerId: "...",
    recordId: "...",
    fileToken: "...",
    progressSubscriber$: {
      next: (progressPercentage: number) => {
          console.log(`Download progress: ${progressPercentage}`);
      }
    }
});
```

NodeJs

```typescript
const file: ArrayBuffer = await sd.files.download({
    sidedrawerId: "...",
    recordId: "...",
    fileNameWithExtension: "...",
});
```

Create an instance of single SDK module:

```javascript
import { Context, Records } from "@sidedrawer/sdk";

const context = new Context({
    accessToken: '...'
});

const records = new Records(context);
```

or

```javascript
const { SideDrawer } = require("@sidedrawer/sdk");

const context = new SideDrawer.Context({
    accessToken: '...'
});

const records = new SideDrawer.Records(context);
```
