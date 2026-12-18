# Deploying Camel Up 2nd Edition (Oasis 3D)

Static Vite build. No server, database, or secrets. `vite.config.ts` uses
`base: './'`, so the same `dist/` works at a domain root or any subpath
(GitHub Pages project pages included).

## Build locally

```powershell
npm ci
npm run build      # tsc --noEmit && vite build -> dist/
npm run preview    # http://localhost:4173
```

`dist/` is the only folder to upload. `audio/` and `oasis_glb/` live in
`public/` and are copied as-is; the Three.js vendor chunk is split into
`assets/three-vendor-*.js`.

## Vercel (recommended, free Hobby tier)

1. Push the repo to GitHub.
2. In Vercel: **Add New… → Project → Import** the repo.
3. Framework preset: **Vite**. Build `npm run build`, output `dist`.
   `vercel.json` already sets these, plus SPA rewrites and immutable
   caching for `/assets`, `/audio`, `/oasis_glb`.
4. Deploy. Every push to the default branch redeploys.

CLI alternative:

```powershell
npx vercel --prod
```

## Cloudflare Pages (free)

1. **Workers & Pages → Create → Pages → Connect to Git**.
2. Build command `npm run build`, output directory `dist`.
3. No environment variables needed. SPA routing is unnecessary because the
   app uses `?ui=oasis` / `?ui=legacy` query flags on `/`.

## GitHub Pages (free, subpath-safe)

1. Repo **Settings → Pages → Source: GitHub Actions**.
2. Add `.github/workflows/pages.yml`:

```yaml
name: pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: github-pages
    steps:
      - uses: actions/deploy-pages@v4
```

`base: './'` means no `--base=/repo-name/` flag is required.

## Post-deploy checks

- `https://<host>/` boots Oasis 3D; `https://<host>/?ui=legacy` boots the
  legacy DOM UI.
- DevTools console clean; `audio/bgm-oasis.mp3` and `audio/sfx-die-pop.mp3`
  return 200.
- Mobile 390×844: no horizontal scroll, speech bubble clear of the dice bar.
