import { MediaQuery } from 'svelte/reactivity';

// Which screens get the phone layout. The choice is made from the room there
// is, never from the device or browser name:
//
// - up to 860px wide: the phone layout. Up to 640px the tabs run along the
//   bottom; from 641px (tablets held upright) they stand in a rail on the left.
// - up to 960px wide but at most 500px tall (a phone on its side): the phone
//   layout with the rail, since height is what is scarce there.
// - anything larger: the desktop layout.
//
// CSS can't share a media query between files, so stylesheets repeat these
// strings word for word; viewport.test.ts checks that they stay the same.

/** The phone layout, in any orientation. */
export const PHONE = '(max-width: 860px), (max-width: 960px) and (max-height: 500px)';
/** The phone layout with its tabs in a rail on the left. */
export const RAIL = '(min-width: 641px) and (max-width: 860px), (min-width: 560px) and (max-width: 960px) and (max-height: 500px)';

/** A phone on its side: little height to spare. */
export const LANDSCAPE = '(min-width: 560px) and (max-width: 960px) and (max-height: 500px)';

/** For behaviour that can't be done in CSS. False on the server and until the page is interactive. */
export const phone = new MediaQuery(PHONE, false);
