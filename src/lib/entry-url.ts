// Entry addresses in links: /c/:campaign/e/<unique identifier>. Data that
// carries no identifier falls back to the id, which redirects to it.

export const entryKey = (e: { id: string; slug?: string | null }): string => e.slug || e.id;
