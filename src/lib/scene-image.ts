import { artSvg } from '#lib/art';
import { svgDataUrl, type SceneSettings } from '#lib/login-look';
import type { SceneArt, ThemeBanner } from '#lib/types';

/**
 * The artwork behind a page scene, for a signed-in member (URLs under the
 * campaign's members-only theme-assets): the custom image, the campaign banner
 * as published now (uploaded image or generated cover art), or null for the
 * theme background. Missing files are caught by PageScene, which falls back.
 */
export function memberSceneImage(s: Pick<SceneSettings, 'background' | 'image'>, banner: Pick<ThemeBanner, 'source' | 'image'>, cover: SceneArt, assets: string): string | null {
	if (s.background === 'custom') return s.image ? `${assets}/${s.image}` : null;
	if (s.background !== 'banner') return null;
	if (banner.source === 'upload') return banner.image ? `${assets}/${banner.image}` : null;
	if (banner.source === 'cover') return svgDataUrl(artSvg(cover, ''));
	return null;
}
