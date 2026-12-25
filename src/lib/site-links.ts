// The same cards, entry links and images are drawn inside the campaign
// (/c/<slug>/…) and on the public site (/…), which has its own addresses.

type Where = { params: Record<string, string | undefined>; data: Record<string, unknown> };

/** What entry, kind and search links start with on this page; null outside both. */
export function linkBase(page: Where): string | null {
	return page.params.campaign ? `/c/${page.params.campaign}` : page.data.publicSite ? '' : null;
}

/** The `slug` picture addresses are made from (see uploadUrl): '' on the public site, null outside both. */
export function uploadSlug(page: Where): string | null {
	return page.params.campaign ?? (page.data.publicSite ? '' : null);
}
