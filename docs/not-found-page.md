# 404 Page Builder

Members with **Manage Campaign** design the campaign's 404 page in **Campaign Settings → Appearance → 404 Page Builder** (`/c/:slug/configuration/appearance/not-found`), after the Homepage Builder and the [Login Page Builder](login-page.md), with the same access.

## Controls

| Section | Settings |
| --- | --- |
| Heading and message | "404" always shows. Heading (default "Page not found", up to 80 characters) and message (up to 300). |
| Primary button | Label (up to 40) and destination: Campaign Home (default), Bookmarks, Maps, Relations or Sign In. |
| Background, Image placement, Overlay | The same controls as the Login Page Builder: theme default, campaign banner (follows banner changes) or a custom image; focal point; None, Solid, Linear or Radial gradient with colour, opacity and direction. |
| Layout | Card on the left, centre or right on desktop; centred on phones. |

Desktop and mobile previews draw the same `NotFoundScene` component as the live page. Nothing changes until **Save**; **Discard changes** and **Reset to defaults** work as in the Login Page Builder. Settings are stored on the campaign (`campaign.notFound`, optional, no data version bump).

## Where it shows

- Any address under `/c/:slug/` that no page answers (a catch-all route, `[...rest]`) and every 404 a campaign page already returns (a missing or unshared entry, a settings page the viewer can't open) render `src/routes/c/[campaign]/+error.svelte`, with HTTP status 404.
- The campaign layout must load first, so only signed-in members of the campaign see this page: its branding and artwork are theirs to see, and images use the members-only theme-assets URLs. Signed-out visitors are still sent to `/login` (or get 401 from non-page requests) before any 404.
- Unknown campaigns, addresses outside `/c/`, and every error other than 404 keep the app's default error page (`DefaultError.svelte`).
- A banner switched off, a deleted image or one that fails to load falls back to the theme background.

End-to-end check: `scripts/verify-not-found.mjs`.
