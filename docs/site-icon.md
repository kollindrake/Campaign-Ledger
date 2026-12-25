# Site icon

Campaign Settings → Appearance → Theme → **Branding** → **Site icon** sets the icon in browser tabs and bookmarks. Like every theme setting, a new icon goes live when the theme is published.

## Uploading

- **ICO files** are checked (a sound icon directory, up to 1 MB) and used as they are.
- **Any other supported image**, up to 10 MB, is converted to ICO: PNG, JPEG, WebP, GIF, SVG, BMP, TIFF, AVIF and HEIC/HEIF. The type is read from the file's bytes, never its name.
- After choosing an image, the **Adjust site icon** dialog opens: Fit (default) or Fill, zoom, drag (or arrow keys) to reposition, a transparent (default) or solid background, Reset adjustments, Cancel and Apply icon. Live previews show 16, 32, 48 and 128 px and a mock browser tab.
- Images under 256 × 256 are accepted with a warning that they may look soft.

## Conversion

Everything runs inside the app (no outside service): `src/lib/server/images/` is a reusable module (`convert.ts`) meant to be shared with other image tools later.

- Decoders: Sharp/libvips for PNG, JPEG, WebP, GIF, SVG, TIFF and AVIF; `heic-decode` (libheif as WebAssembly) for HEIC/HEIF, because Sharp's prebuilt binaries leave out the HEVC codec; a built-in BMP reader (`bmp.ts`), because libvips has none.
- EXIF orientation is applied, animated GIF/WebP/AVIF/HEIC use their first frame, TIFF its first page, and metadata is dropped.
- Limits: 10 MB, 20,000 px on a side, 100 megapixels, checked from the header before decoding. Damaged or truncated files are refused with a message naming the format.
- **SVG** is cleaned before rasterising: DOCTYPE entities are refused; scripts, event handlers, `foreignObject`, external `href`s, `@import` and external `url()`s are removed. Only `#fragment` links and inline `data:` raster images stay. The renderer (resvg) runs no scripts and fetches nothing.
- The result is one ICO with 16, 24, 32, 48, 64, 128 and 256 px images: up to 64 px as 32-bit bitmaps with an AND mask (read by every Windows version and browser), 128 and 256 px as PNG. Rectangular images are centred on a transparent square; resampling is Lanczos. Files stay well under 1 MB.

## Where it shows

- Campaign pages use the icon of the theme they show (a GM's draft preview included).
- Sign-in, setup, error and 404 pages use the published icon through `/site-icon/<file>`, which serves only the published icon to signed-out visitors; other uploads stay members-only under `/c/:slug/theme-assets/`.
- Icons are stored under content-hash names, so a changed icon gets a new address: browsers fetch it at once and the tab updates after publishing (the root layout re-reads the icon on publish).
- With no icon set, the Ledger's own `/favicon.ico` stays: Lucide's Orbit.

## Requirements and limits

- `npm ci` installs Sharp's prebuilt libvips for the machine (Linux x64/arm64 with glibc or musl, which covers Codespaces and WSL Ubuntu, plus macOS and Windows). Nothing is compiled. If Sharp ever reports a missing binary, the install skipped optional packages: run `npm install --include=optional`.
- HEIC/HEIF goes through the WebAssembly decoder, which is slower than the native ones (about half a second for a 1-megapixel image, a few seconds for a 12-megapixel phone photo) and decodes the whole image in memory.
- Multi-image HEIC files and multi-page TIFFs use their first image.
- Only the browser-tab icon changes. The Apple touch icon (home-screen shortcut on iOS) and the `/favicon.ico` that some tools request directly stay the Ledger's.
