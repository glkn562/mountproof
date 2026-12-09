# Mountproof

Check whether your static build will load at its deployment subpath before you upload it. Mountproof opens the same folder under each prefix in Chromium, traces the asset requests, and shows where a misplaced file actually exists.

![Actual Windows CLI output showing that the same build passes at root and fails under /docs/](docs/prefix-report.png)

## Try it in one command

Clone this repository (or download and extract its ZIP), open a terminal in the folder containing `package.json`, and run this with Node.js 22+ and npm:

```sh
npm run quickstart
```

This installs two pinned packages and Playwright’s matching Chromium headless shell, then runs three examples. The first build passes at `/` and breaks at `/docs/`. A one-line change to its script URL makes both mounts pass. In the third example, a JSON request gets an HTTP 200 containing the SPA’s HTML. The demo exits successfully when those expected results match. Replay the captured Windows session with `asciinema play docs/demo.cast`. [Terminal recording](docs/demo.cast)

## Check your own build

Build your app as usual. From the Mountproof folder, pass the path to the emitted directory and the prefix your host will use.

```sh
node bin/mountproof.js ../my-app/dist --base /my-repo/
```

Compare mounts, test a deep route with a catch-all HTML rewrite, or save a CI report:

```sh
node bin/mountproof.js ../my-app/dist --base / --base /my-repo/
node bin/mountproof.js ../my-app/dist --base /my-repo/ --spa --page dashboard --page settings/
node bin/mountproof.js ../my-app/dist --base /my-repo/ --json > mountproof-report.json
```

Pages are relative to each base. The default entry is the mount root. Use `--wait 2000` for requests scheduled after load (default 500 ms). Run `node bin/mountproof.js --help` for all options. To use the shorter `mountproof` command across projects, run `npm link` from this folder after installing the dependencies.

## Run before a GitHub Pages deploy

For a Vite project published at `https://<owner>.github.io/<repo>/`, set `base: '/<repo>/'` in `vite.config.js` (or pass the same value to `vite build --base`). For a site served at the root, use `/`. Mountproof's `--base` must match the path where the build will be served.

On Ubuntu GitHub Actions with Node.js 22+, add this step after the app build and before uploading the Pages artifact. Replace `my-repo` with your repo name and `dist` if your build writes elsewhere. This pins the checker to a known revision:

```yaml
- name: Check Pages asset paths
  run: |
    git clone https://github.com/glkn562/mountproof.git .mountproof
    git -C .mountproof checkout --detach 3befb86e3d5a02bb379710294c2156f1a67748e1
    (cd .mountproof && npm ci && npx playwright-core install --with-deps --only-shell chromium)
    node .mountproof/bin/mountproof.js dist --base /my-repo/
```

A finding fails the step and reports the requesting page and resolved asset URL. Upload only your build output, not the `.mountproof` folder. Use `--spa --page dashboard` for a deep-route check only if your host rewrites that route to `index.html`; this flag simulates the rewrite, it does not configure the host.

## Reading a finding

This is output from the included demo:

```text
FAIL  /docs/  · 2 local requests
  404 off-prefix  script  GET /assets/app.js
    From /docs/
    File exists at /docs/assets/app.js. For Vite, build with base '/docs/'.
```

The page asked for a file at the site root. Mountproof checked the build inventory before suggesting the prefixed location. For a Vite project hosted at `/docs/`, rebuild with `vite build --base /docs/` and check the new output. For hand-written HTML, inspect the reference on the reported page. A relative reference also has to work on any deep route where you serve that HTML.

| Result | How to use it |
| --- | --- |
| `off-prefix` | The resolved path leaves the deployment mount. A verified alternative appears when the corresponding file exists. |
| `missing` | Check the emitted filename, case and parent directory. Lookup is case-sensitive even on Windows. |
| `html-fallback` | A resource request received the SPA shell. Check the asset path and the host’s catch-all rewrite. |
| `html-asset` | An asset response has an HTML content type or starts with an HTML document signature. Inspect the emitted file. |

**Exit codes:** `0` means no findings in the observed requests, `1` means findings, and `2` means invalid input or an incomplete run. `--json` includes the tested entry, requesting page, full resolved loopback URL, status, resource type and hint. Operational errors go to stderr.

## Where it fits

Vite’s deployment guide distinguishes root sites from project sites that require a repository prefix. A real GitHub Pages report shows how the wrong asset path surfaces as a browser MIME error. [Vite deployment guide](https://vite.dev/guide/static-deploy.html) · [Original user report](https://github.com/vitejs/vite/discussions/13910)

Use `vite preview` for interactive inspection, lychee for checking hyperlinks in documents, and a custom Playwright suite for workflows involving clicks or login. Mountproof packages a narrower check: run an existing build against several mounts and get CI findings for requests that JavaScript, CSS and HTML actually trigger. [Vite preview](https://vite.dev/guide/static-deploy.html#testing-the-app-locally) · [lychee](https://github.com/lycheeverse/lychee) · [Playwright network testing](https://playwright.dev/docs/network)

## Scope

- Supply a trusted local build folder. Each page gets a fresh Chromium context and a temporary server bound to `127.0.0.1`. External HTTP requests are blocked and counted. WebSockets are closed and service workers are disabled. Package and browser installation require network access on first use.
- The preview serves exact-case regular files, handles directory indexes and optionally rewrites in-prefix misses to `index.html`. HTML document navigations and deliberate HTML fetches can legitimately receive the SPA shell. Symlinks are skipped.
- Results cover page loads and requests observed during the wait window. Add `--page` for important entry routes. User interactions, application console errors, APIs, SSR, host-specific redirects, CDN headers and range requests need separate testing. A blocked external script can reduce the requests your app makes.
- For an existing Chromium installation, run `npm ci` and `npm run demo`. The launcher tries Playwright Chromium, Chrome, then Edge. Set `MOUNTPROOF_BROWSER` to select an executable. Minimal Linux images may also need Playwright's Chromium system dependencies.

## Tests and credits

Run `npm test` after setup. The tests cover CLI exit codes, executed JavaScript fetches, multiple prefixes, directory redirects, SPA fallback, external requests, exact-case filenames and URL decoding. Native Windows verification also used two real Vite 8.4.2 production builds. The root-built artifact had two misplaced assets under `/docs/`; rebuilding with the deployment base produced zero findings. The repository includes a Windows/Linux GitHub Actions matrix for future runs.

An original tool developed for Gal with Codex AI assistance for implementation, documentation and testing. The motivating research was about Vite’s URL handling. Mountproof runs independently of Vite. Project source and examples use the [MIT license](LICENSE). Browser automation uses [Playwright Core](https://github.com/microsoft/playwright) (Apache-2.0), and file types use [mrmime](https://github.com/lukeed/mrmime) (MIT). The source archive contains neither dependency nor a browser binary.
