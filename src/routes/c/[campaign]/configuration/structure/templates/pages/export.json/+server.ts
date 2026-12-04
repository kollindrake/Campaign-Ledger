import { error } from '@sveltejs/kit';
import { worldConfigContext } from '#lib/server/context';
import { jsonDownload } from '#lib/server/template-library';
import { exportTemplate, templatesOf } from '#lib/server/templates';

// Export page templates as JSON: ?id=<template> for one, else all of them (archived included).
export const GET = ({ params, locals, url }) => {
	const { data, world } = worldConfigContext(params.campaign, locals.viewer);
	const id = url.searchParams.get('id');
	const list = templatesOf(data, world.id, { includeArchived: true }).filter((t) => !id || t.id === id);
	if (id && !list.length) error(404, 'Not found');
	if (id) return jsonDownload(`template-${list[0].name}`, exportTemplate(list[0]));
	return jsonDownload(`templates-${world.name}`, { format: 'campaign-ledger/page-templates', version: 1, items: list.map(exportTemplate) });
};
