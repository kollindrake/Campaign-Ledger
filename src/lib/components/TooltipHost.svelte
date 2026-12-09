<script lang="ts" module>
	/** How long the pointer rests on a control before its tooltip shows. */
	export const TOOLTIP_DELAY = 400;
	/** Keyboard focus shows the tooltip sooner. */
	export const TOOLTIP_FOCUS_DELAY = 150;
</script>

<script lang="ts">
	// Campaign Ledger's shared tooltip, mounted once in the root layout.
	//
	// It shows for any control that has one of, in order:
	//   data-tip="…"   explicit tooltip text (data-tip="off" turns it off)
	//   title="…"      the native title is taken over, so the browser's own
	//                  tooltip does not also appear
	//   aria-label="…" on an icon-only button or link (no visible text)
	// on pointer hover (after a short delay) and on keyboard focus. It sits in
	// the top layer (popover) so dialogs and scroll containers never clip it,
	// flips below the control near the top of the window, and stays inside the
	// viewport. Colours are the theme's ink and surface, inverted, so it reads
	// in light, dark and custom campaign themes. Escape hides it.
	//
	// Screen readers: icon-only controls keep their aria-label as their name.
	// Tooltip text that says more than the name (for example why a control is
	// disabled) is linked with aria-describedby while it shows, and an element
	// whose only name was its title keeps it as aria-label.
	import { onMount } from 'svelte';

	const ID = 'ledger-tooltip';
	let tip = $state<HTMLDivElement>();
	let text = $state('');
	let shown = $state(false);
	let pos = $state({ x: 0, y: 0, below: false });

	let target: HTMLElement | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastHidden = 0;

	const CANDIDATE = '[data-tip], [title], button[aria-label], a[aria-label], [role="button"][aria-label], [role="tab"][aria-label], [role="option"][aria-label], summary[aria-label]';

	/** Text the user can see inside an element, ignoring visually-hidden helpers and icons. */
	function visibleText(el: Element): string {
		let out = '';
		const walk = (n: Node) => {
			if (n.nodeType === Node.TEXT_NODE) out += n.textContent ?? '';
			else if (n instanceof Element && !n.classList.contains('visually-hidden') && n.tagName.toLowerCase() !== 'svg') n.childNodes.forEach(walk);
		};
		el.childNodes.forEach(walk);
		return out.replace(/\s+/g, ' ').trim();
	}

	function tipFor(el: HTMLElement): string | null {
		const explicit = el.dataset.tip;
		if (explicit === 'off') return null;
		if (explicit) return explicit;
		const title = el.getAttribute('title') ?? el.dataset.tipTitle;
		if (title) return title;
		const label = el.getAttribute('aria-label');
		if (label && !visibleText(el)) return label;
		return null;
	}

	function find(from: EventTarget | null): HTMLElement | null {
		let el = from instanceof Element ? (from.closest(CANDIDATE) as HTMLElement | null) : null;
		while (el) {
			if (el.id === ID) return null;
			if (tipFor(el)) return el;
			el = el.parentElement?.closest(CANDIDATE) as HTMLElement | null;
		}
		return null;
	}

	function adoptTitle(el: HTMLElement) {
		const title = el.getAttribute('title');
		if (!title) return;
		// keep the name for assistive tech when the title was all it had
		if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !visibleText(el)) el.setAttribute('aria-label', title);
		el.dataset.tipTitle = title;
		el.removeAttribute('title');
	}

	function describe(el: HTMLElement, on: boolean) {
		const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== ID);
		const name = el.getAttribute('aria-label') ?? visibleText(el);
		if (on && text && text !== name) ids.push(ID);
		if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
		else el.removeAttribute('aria-describedby');
	}

	function place() {
		if (!target || !tip) return;
		const r = target.getBoundingClientRect();
		const t = tip.getBoundingClientRect();
		const gap = 6;
		const margin = 8;
		const below = r.top - t.height - gap < margin;
		const y = below ? r.bottom + gap : r.top - t.height - gap;
		const x = Math.min(Math.max(margin, r.left + r.width / 2 - t.width / 2), window.innerWidth - t.width - margin);
		pos = { x, y: Math.min(y, window.innerHeight - t.height - margin), below };
	}

	async function open(el: HTMLElement) {
		const t = tipFor(el);
		if (!t || !el.isConnected) return;
		adoptTitle(el);
		if (target && target !== el) describe(target, false);
		target = el;
		text = t;
		shown = true;
		try {
			if (tip && !tip.matches(':popover-open')) tip.showPopover();
		} catch {
			/* popover unsupported: falls back to a fixed element */
		}
		await Promise.resolve();
		requestAnimationFrame(place);
		describe(el, true);
	}

	function close() {
		clearTimeout(timer);
		if (target) describe(target, false);
		if (shown) lastHidden = Date.now();
		target = null;
		shown = false;
		try {
			if (tip?.matches(':popover-open')) tip.hidePopover();
		} catch {
			/* ignore */
		}
	}

	function schedule(el: HTMLElement, delay: number) {
		clearTimeout(timer);
		// moving from one control to the next keeps tooltips "warm"
		const warm = shown || Date.now() - lastHidden < 300;
		timer = setTimeout(() => open(el), warm ? 0 : delay);
	}

	onMount(() => {
		const over = (e: PointerEvent) => {
			if (e.pointerType === 'touch') return;
			const el = find(e.target);
			if (!el) return;
			if (el === target) return;
			if (el.dataset.tipTitle === undefined) adoptTitle(el);
			schedule(el, TOOLTIP_DELAY);
		};
		const out = (e: PointerEvent) => {
			const el = find(e.target);
			if (!el) return;
			const to = e.relatedTarget as Node | null;
			if (to && el.contains(to)) return;
			if (el === target || !shown) close();
		};
		const focusIn = (e: FocusEvent) => {
			const el = find(e.target);
			if (!el) return;
			const keyboard = (e.target as Element).matches?.(':focus-visible');
			if (!keyboard) return;
			focusSeq++;
			schedule(el, TOOLTIP_FOCUS_DELAY);
		};
		// focusout also fires while Svelte removes a focused button during an
		// update, where changing state is not allowed: close a moment later,
		// unless focus moved straight on to another control with a tooltip.
		let focusSeq = 0;
		const focusOut = () => {
			const seq = ++focusSeq;
			queueMicrotask(() => seq === focusSeq && close());
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && shown) close();
		};
		const down = () => close();
		const moved = () => shown && close();
		document.addEventListener('pointerover', over);
		document.addEventListener('pointerout', out);
		document.addEventListener('focusin', focusIn);
		document.addEventListener('focusout', focusOut);
		document.addEventListener('keydown', key, true);
		document.addEventListener('pointerdown', down, true);
		window.addEventListener('scroll', moved, true);
		window.addEventListener('resize', moved);
		return () => {
			close();
			document.removeEventListener('pointerover', over);
			document.removeEventListener('pointerout', out);
			document.removeEventListener('focusin', focusIn);
			document.removeEventListener('focusout', focusOut);
			document.removeEventListener('keydown', key, true);
			document.removeEventListener('pointerdown', down, true);
			window.removeEventListener('scroll', moved, true);
			window.removeEventListener('resize', moved);
		};
	});
</script>

<div
	bind:this={tip}
	id={ID}
	class="ledger-tooltip"
	class:shown
	class:below={pos.below}
	role="tooltip"
	popover="manual"
	style:left="{pos.x}px"
	style:top="{pos.y}px"
>
	{text}
</div>

<style>
	.ledger-tooltip {
		position: fixed;
		inset: auto;
		margin: 0;
		z-index: 10000;
		max-width: min(18rem, calc(100vw - 16px));
		padding: 0.3rem 0.55rem;
		border: 1px solid color-mix(in srgb, var(--surface, #fff) 25%, transparent);
		border-radius: 6px;
		background: var(--ink, #1d1a16);
		color: var(--surface, #fffdf8);
		font: 600 0.78rem/1.35 var(--font-ui, system-ui, sans-serif);
		letter-spacing: 0.01em;
		text-align: center;
		overflow-wrap: anywhere;
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
		pointer-events: none;
		opacity: 0;
		visibility: hidden;
		transition: opacity 0.12s ease;
	}
	.ledger-tooltip.shown {
		opacity: 1;
		visibility: visible;
	}
	.ledger-tooltip:popover-open {
		display: block;
	}
	@media (prefers-reduced-motion: reduce) {
		.ledger-tooltip {
			transition: none;
		}
	}
</style>
