# Login Page Builder

Game Masters style the sign-in page in **Campaign Settings → Appearance → Login Page Builder** (`/c/:slug/configuration/appearance/login`), next to the Homepage Builder and with the same access (Game Masters who can configure the campaign; everyone else gets a 404).

## Controls

| Section | Settings |
| --- | --- |
| Background | **Theme default** (the plain Ledger background), **Campaign banner** (follows whatever Appearance → Theme → Branding publishes, uploaded image or generated cover art), or **Custom image** (uploaded here, PNG/JPEG/WebP/GIF up to 8 MB, resized in the browser like the Homepage Builder's images). |
| Image placement | A focal point (click, drag or arrow keys). The image always covers the screen; the focal point decides what phones keep when they crop a wide picture. Defaults to the centre. |
| Overlay | None, Solid, Linear gradient or Radial gradient, with colour and opacity, plus direction for linear gradients. Only drawn over artwork. Default: a dark top-to-bottom gradient at 45%. |
| Sign-in card | Left, centre or right on desktop (phones always centre it); Solid, Translucent or Paper surface, all from the Ledger theme tokens and light/dark mode. |
| Branding | Show or hide the campaign name and the logo independently. The logo is the campaign logo from Theme → Branding, or the Campaign Ledger mark when none is uploaded. The heading is always "Sign in". |

## Preview, Save and Reset

- Desktop (1280 px) and mobile (390 px) previews update as you change settings. They draw the same `LoginScene` component as `/login`, so crops, gradients and card positions match. The preview frames hold no form and are inert, so they can never submit credentials.
- Nothing reaches `/login` until **Save**. **Discard changes** goes back to the saved settings. **Reset to defaults** removes the saved settings and brings back the built-in sign-in page.
- Settings are stored on the campaign (`campaign.login`, optional, no data version bump). A campaign without them keeps the built-in sign-in page (theme background, centred solid card, Campaign Ledger mark).

## Before sign-in

- `/login` always shows the deployment's primary campaign (one deployment = one campaign); `next=` only decides where sign-in returns to.
- Uploaded images stay members-only under `/c/:slug/theme-assets`. Signed-out visitors get only the files the saved look shows (its background and the logo) from `/login/art/<file>`; anything else is a 404.
- A banner switched off, a deleted image or an image that fails to load falls back to the theme background, and the form stays usable.

End-to-end check: `scripts/verify-login-page.mjs` (see its header for how to start the server).
