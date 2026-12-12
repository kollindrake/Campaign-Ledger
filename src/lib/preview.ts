import type { LayoutId, NavGroupId, SectionConfig } from './types';

export type PreviewSection = Pick<SectionConfig, 'id' | 'type' | 'title' | 'enabled'>;

export interface SettingsDraft {
	name?: string;
	tagline?: string;
	layout: LayoutId;
	coverPreset: string;
	accent: string;
	navGroups: NavGroupId[];
	sections: PreviewSection[];
}

export interface SettingChange {
	field: 'name' | 'tagline' | 'layout' | 'cover' | 'accent' | 'nav' | 'sections';
	label: string;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function cloneSettings(settings: SettingsDraft): SettingsDraft {
	return {
		...(settings.name !== undefined ? { name: settings.name } : {}),
		...(settings.tagline !== undefined ? { tagline: settings.tagline } : {}),
		layout: settings.layout,
		coverPreset: settings.coverPreset,
		accent: settings.accent,
		navGroups: [...settings.navGroups],
		sections: settings.sections.map((s) => ({
			id: s.id,
			type: s.type,
			title: s.title,
			enabled: s.enabled
		}))
	};
}

export function safeAccent(accent: string, fallback: string): string {
	return HEX_COLOR.test(accent) ? accent : fallback;
}

export function diffSettings(
	saved: SettingsDraft,
	draft: SettingsDraft,
	labels: { layouts?: Record<string, string>; covers?: Record<string, string> } = {}
): SettingChange[] {
	const changes: SettingChange[] = [];

	if (saved.name !== undefined && draft.name !== undefined && saved.name.trim() !== draft.name.trim()) {
		changes.push({ field: 'name', label: 'Campaign name updated' });
	}

	if (saved.tagline !== undefined && draft.tagline !== undefined && saved.tagline.trim() !== draft.tagline.trim()) {
		changes.push({ field: 'tagline', label: 'Tagline updated' });
	}

	if (saved.layout !== draft.layout) {
		const from = labels.layouts?.[saved.layout] ?? saved.layout;
		const to = labels.layouts?.[draft.layout] ?? draft.layout;
		changes.push({ field: 'layout', label: `Layout: ${from} → ${to}` });
	}

	if (saved.coverPreset !== draft.coverPreset) {
		const from = labels.covers?.[saved.coverPreset] ?? saved.coverPreset;
		const to = labels.covers?.[draft.coverPreset] ?? draft.coverPreset;
		changes.push({ field: 'cover', label: `Cover: ${from} → ${to}` });
	}

	if (saved.accent.toLowerCase() !== draft.accent.toLowerCase()) {
		changes.push({ field: 'accent', label: `Accent: ${saved.accent} → ${draft.accent}` });
	}

	const savedNav = new Set(saved.navGroups);
	const draftNav = new Set(draft.navGroups);
	const navChanged = savedNav.size !== draftNav.size || [...savedNav].some((g) => !draftNav.has(g));
	if (navChanged) {
		changes.push({ field: 'nav', label: 'Navigation updated' });
	}

	const sectionsChanged =
		saved.sections.length !== draft.sections.length ||
		saved.sections.some((sec, i) => {
			const next = draft.sections[i];
			return !next || sec.id !== next.id || sec.enabled !== next.enabled || sec.title.trim() !== next.title.trim();
		});
	if (sectionsChanged) {
		changes.push({ field: 'sections', label: 'Sections updated' });
	}

	return changes;
}
