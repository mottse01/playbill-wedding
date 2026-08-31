# Playbill Wedding Site

This repository builds two pages from one Vite project:

- **`/`** — the wedding site (`index.html`, `src/`).
- **`/sightread.html`** — **Prima Vista**, a piano sight-reading trainer
  (`src/sightread/`). See [`src/sightread/README.md`](src/sightread/README.md)
  for its architecture and [`COMPETITIVE-ANALYSIS.md`](COMPETITIVE-ANALYSIS.md)
  for the research it was built from.

## Development

- `npm run dev` starts the local Vite server.
- `npm run build` creates a production build.
- `npm run preview` serves the built output.

## Image Optimization Workflow

- Original high-resolution source images are stored in `assets-originals/`.
- Optimized delivery assets are generated into `public/optimized/`.
- Run `npm run optimize-images` any time source images change.

The site uses AVIF and WebP `picture` sources with responsive `srcset` so mobile and desktop both download smaller images.
