import { db } from '#lib/server/store';
import { publishedSiteIcon } from '#lib/server/site-icon';

// Every page, signed in or not, shows the campaign's published site icon
// (see +layout.svelte). This load reads nothing from the URL, so it runs once
// per visit and again only on invalidateAll (after publishing a theme).
export const load = () => ({ siteIcon: publishedSiteIcon(db()) });
