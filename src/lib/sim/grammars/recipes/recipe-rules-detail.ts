/** Slot 3 (`detail`) rule fragments; each composes on top of any typology and construction. */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import * as parts from './recipe-rule-parts.ts';

const { band, box, flanked, opening, splitX, splitY, transom, windowed, WINDOW_GUARD } = parts;

/** Clean unsplit glazing (keeps the active construction's base `Window`). */
export const plain: RuleMap = {};

/** Classical windows: upper transom and deeper lintel on rich floors. */
export const classic: RuleMap = {
	Window: [
		{ when: { attrs: { ornament: 'rich' }, ...WINDOW_GUARD }, ...transom('28%') },
		{ when: { height: { min: 1.5 }, ...WINDOW_GUARD }, ...transom('22%') },
		{ use: 'Glazing' }
	],
	Lintel: [{ when: { attrs: { ornament: 'rich' } }, ...box('trim', 0.18) }, box('trim', 0.08)]
};

/** Industrial steel sashes: split vertical mullions with upper transom bars. */
export const factory: RuleMap = {
	Window: windowed(splitX(['Pane', '1fr'], ['Mullion', 0.07], ['Pane', '1fr']), 'Glazing'),
	Pane: transom('32%'),
	Mullion: box('frame', 0.04),
	Glazing: opening('glass', 'frame', 'wall', { frame: 0.05, reveal: 0.28, depth: 0.01 })
};

/** Orientation-aware sun shading: horizontal brise-soleil louvers on south faces. */
export const shading: RuleMap = {
	Window: [
		{
			when: { orientation: 'south', ...WINDOW_GUARD },
			...splitY(['Glazing', '1fr'], ['Louvers', 0.72])
		},
		{ use: 'Glazing' }
	],
	Louvers: parts.repeat('y', { fit: 'stretch' }, ['Slat', 0.07], ['Gap', 0.11]),
	Gap: { part: 'opening', material: 'glass', revealMaterial: 'trim', frame: 0, reveal: 0.14 },
	Slat: box('trim', 0.55)
};

/** Adaptive reuse: preserves `BaseRow` below floor 2 and adds timber floors above. */
export const adaptiveReuse: RuleMap = {
	...classic,
	Floor: parts.crowned(
		0.35,
		['ReuseCornice', 0.3],
		{ when: { floor: 1 }, ...parts.topped(['Belt', 0.35]) },
		{ use: 'Row' }
	),
	Row: [{ when: { floor: { min: 2 } }, use: 'TimberBays' }, { use: 'BaseRow' }],
	TimberBays: parts.repeat('x', { index: 'bay' }, ['TimberBay', 3.4]),
	TimberBay: windowed(flanked('TimberFin', 0.18, 'TimberOpening'), 'TimberSkin'),
	TimberOpening: splitY(['TimberSkin', 0.45], ['TimberGlazing', '1fr'], ['TimberSkin', 0.3]),
	TimberGlazing: opening('glass', 'frame', 'timber', { frame: 0.06, reveal: 0.1, depth: 0.1 }),
	TimberFin: box('timber', 0.32),
	TimberSkin: box('timber', 0.1),
	Belt: band('trim', 0.24),
	ReuseCornice: band('timber', 0.3)
};
