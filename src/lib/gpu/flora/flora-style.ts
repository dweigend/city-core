/** Live A8 appearance controls of the Flora overlay. They never enter the scene JSON. */

import { validateNumber } from '../../sim/value-validation.ts';
import { type FloraStyleName, floraStyles } from './craft/craft-style.ts';

export type { FloraStyleName } from './craft/craft-style.ts';

/** A8 display controls for plants, water and eco-hardware. */
export interface FloraStyle {
	/** Draw the Flora overlay. Hiding skips all draws and physics without releasing buffers. */
	visible: boolean;
	/** Finish of all flora materials. */
	style: FloraStyleName;
	/** Graphic simplification in [0, 1]. */
	abstraction: number;
	/** Wind strength in [0, 1.5]; at 0 all plants settle and stop costing time. */
	wind: number;
	/** Draw falling water and run the algae culture. */
	showWater: boolean;
	/** Day in [0, 365] for display only, or null to follow the `Flora` node. */
	dayOfYear: number | null;
	/** Succession year in [0, 30] for display only, or null to follow the `Flora` node. */
	years: number | null;
}

/** Startup Flora appearance: gouache in a light breeze at the season of the node. */
export const defaults = {
	visible: true,
	style: 'gouache',
	abstraction: 0.14,
	wind: 0.58,
	showWater: true,
	dayOfYear: null,
	years: null
} as const satisfies FloraStyle;

const ranges = {
	abstraction: { type: 'number', min: 0, max: 1 },
	wind: { type: 'number', min: 0, max: 1.5 },
	dayOfYear: { type: 'number', min: 0, max: 365 },
	years: { type: 'number', min: 0, max: 30 }
} as const;

/** Renderer-local Flora controls. The overlay reads them once per frame. */
export class FloraControls implements FloraStyle {
	private values: FloraStyle = { ...defaults };

	get visible(): boolean {
		return this.values.visible;
	}
	set visible(value: boolean) {
		this.values.visible = checkedSwitch('visible', value);
	}

	get style(): FloraStyleName {
		return this.values.style;
	}
	set style(value: FloraStyleName) {
		if (!floraStyles.includes(value)) {
			throw new RangeError(`style must be one of ${floraStyles.join(', ')}`);
		}
		this.values.style = value;
	}

	get abstraction(): number {
		return this.values.abstraction;
	}
	set abstraction(value: number) {
		this.values.abstraction = validateNumber('abstraction', value, ranges.abstraction);
	}

	get wind(): number {
		return this.values.wind;
	}
	set wind(value: number) {
		this.values.wind = validateNumber('wind', value, ranges.wind);
	}

	get showWater(): boolean {
		return this.values.showWater;
	}
	set showWater(value: boolean) {
		this.values.showWater = checkedSwitch('showWater', value);
	}

	get dayOfYear(): number | null {
		return this.values.dayOfYear;
	}
	set dayOfYear(value: number | null) {
		this.values.dayOfYear =
			value === null ? null : validateNumber('dayOfYear', value, ranges.dayOfYear);
	}

	get years(): number | null {
		return this.values.years;
	}
	set years(value: number | null) {
		this.values.years = value === null ? null : validateNumber('years', value, ranges.years);
	}
}

function checkedSwitch(key: string, value: boolean): boolean {
	if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
	return value;
}
