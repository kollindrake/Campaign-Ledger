import type { Campaign, ImportPreset, ImportRun, LedgerData, User } from '#lib/types';
import { readMapping } from '#lib/import/mapping';
import { actorLabel } from '../auth/permissions';
import { canOpenRun } from './access';
import { changed, mutate } from '../store';
import { newId } from '../relations';

// Saved field mappings (Map Fields → Save mapping) and the rows of Import
// History. Presets belong to the campaign, so every importer can reuse them.

export const PRESET_MAX = 100;

export function presetsOf(data: LedgerData, campaign: Campaign) {
	return (data.importPresets ?? [])
		.filter((p) => p.campaignId === campaign.id)
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((p) => ({ id: p.id, name: p.name, destinationKey: p.destinationKey, mapping: p.mapping, updatedAt: p.updatedAt }));
}

export function savePreset(campaign: Campaign, viewer: User, name: string, destinationKey: string, rawMapping: unknown): { id: string } | { error: string } {
	const clean = name.trim().replace(/\s+/g, ' ').slice(0, 80);
	if (!clean) return { error: 'Give the mapping a name.' };
	const mapping = readMapping(rawMapping);
	if (!mapping) return { error: 'That mapping could not be read.' };
	return mutate(
		(d) => {
			d.importPresets ??= [];
			const now = new Date().toISOString();
			const same = d.importPresets.find((p) => p.campaignId === campaign.id && p.name.toLocaleLowerCase() === clean.toLocaleLowerCase());
			if (same) {
				Object.assign(same, { name: clean, destinationKey: destinationKey.slice(0, 120), mapping, updatedAt: now });
				changed('importPresets', same);
				return { id: same.id };
			}
			if (d.importPresets.filter((p) => p.campaignId === campaign.id).length >= PRESET_MAX) return { error: `Up to ${PRESET_MAX} saved mappings. Delete one first.` };
			const p: ImportPreset = { id: newId('imap'), campaignId: campaign.id, name: clean, destinationKey: destinationKey.slice(0, 120), mapping, createdAt: now, createdBy: viewer.id, updatedAt: now };
			d.importPresets.push(p);
			changed('importPresets', p);
			return { id: p.id };
		},
		{ tracked: 'save import preset' }
	);
}

export function deletePreset(campaign: Campaign, id: string): boolean {
	return mutate((d) => {
		const before = (d.importPresets ?? []).length;
		d.importPresets = (d.importPresets ?? []).filter((p) => !(p.id === id && p.campaignId === campaign.id));
		return d.importPresets.length < before;
	});
}

export function historyRows(data: LedgerData, viewer: User, campaign: Campaign) {
	return (data.imports ?? [])
		.filter((r) => canOpenRun(data, viewer, campaign, r))
		.slice()
		.reverse()
		.map((r) => summary(r));
}

export function summary(r: ImportRun) {
	return {
		id: r.id,
		at: r.finishedAt,
		by: actorLabel(r.actorName, r.actorRole),
		fileName: r.fileName,
		format: r.format,
		destination: r.destination.label,
		counts: r.counts,
		status: r.status,
		durationMs: r.durationMs,
		rolledBackAt: r.rolledBackAt ?? null
	};
}
