// The on-screen keyboard covers the bottom of the page without resizing it
// (always on iOS, by default in Chrome on Android). This keeps --kb, the
// height it covers, on <html>, so bars at the bottom of the screen can sit on
// top of it.

/** How much of the bottom of the layout viewport is covered. Pinch zoom also shrinks the visual viewport and is not a keyboard. */
export function coveredBy(layoutHeight: number, vv: { height: number; offsetTop: number; scale: number }): number {
	if (vv.scale > 1.01) return 0;
	const covered = Math.round(layoutHeight - vv.height - vv.offsetTop);
	// browser toolbars sliding in and out move it by a few dozen pixels
	return covered > 80 ? covered : 0;
}

export function trackKeyboard(): () => void {
	const vv = window.visualViewport;
	if (!vv) return () => {};
	const root = document.documentElement;
	const update = () => {
		const kb = coveredBy(window.innerHeight, vv);
		root.style.setProperty('--kb', `${kb}px`);
		root.toggleAttribute('data-keyboard', kb > 0);
	};
	update();
	vv.addEventListener('resize', update);
	vv.addEventListener('scroll', update);
	return () => {
		vv.removeEventListener('resize', update);
		vv.removeEventListener('scroll', update);
		root.style.removeProperty('--kb');
		root.removeAttribute('data-keyboard');
	};
}
