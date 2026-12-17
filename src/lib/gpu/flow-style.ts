/** Live street and block appearance. Material bindings own these uniforms until disposal. */

import { uniform } from 'three/tsl';
import { validateNumber } from '../sim/value-validation.ts';

const modes = ['ribbon', 'heat', 'class', 'profile'] as const;

/** A8 controls shared by the ground paving and raised bridges. */
export interface PathsStyle {
	/** Draw paths and bridges. */
	visible: boolean;
	/** Blend of street paint over ground and deck, in [0, 1]. */
	opacity: number;
	/** Highlight marked walks, demand, hierarchy or stair profiles. */
	colorMode: (typeof modes)[number];
	/** Strength of the warm tint beside a walk, in [0, 1]. */
	halo: number;
}

/** A8 display controls for city massing and derived port indicators. Space occupancy never changes. */
export interface CityStyle {
	/** Draw block or CPU unit solids. */
	visible: boolean;
	/** Nonnegative display height in meters above the highest ground when City.massing is off. */
	blockHeight: number;
	/** Keep the centers of sufficiently wide perimeter blocks open when City.massing is off. */
	courtyards: boolean;
	/** Draw directional plates for derived City and Paths docking ports. */
	ports: boolean;
}

export const defaults = {
	visible: true,
	opacity: 1,
	colorMode: 'ribbon',
	halo: 0.3,
	blockHeight: 9,
	courtyards: true,
	ports: false
} as const;

/** Keeps the palette, blend and visibility live without rasterizing the path mask again. */
export class PathsUniforms implements PathsStyle {
	readonly mode = uniform(modes.indexOf(defaults.colorMode));
	readonly warmth = uniform(defaults.halo);
	readonly blend = uniform(defaults.opacity);
	private shown: boolean = defaults.visible;
	private amount: number = defaults.opacity;

	get visible(): boolean {
		return this.shown;
	}
	set visible(value: boolean) {
		this.shown = checkedSwitch('visible', value);
		this.blend.value = this.shown ? this.amount : 0;
	}

	get opacity(): number {
		return this.amount;
	}
	set opacity(value: number) {
		this.amount = validateNumber('opacity', value, fraction);
		this.blend.value = this.shown ? this.amount : 0;
	}

	get colorMode(): PathsStyle['colorMode'] {
		return modes[this.mode.value];
	}
	set colorMode(value: PathsStyle['colorMode']) {
		const index = modes.indexOf(value);
		if (index < 0) throw new RangeError(`colorMode must be one of ${modes.join(', ')}`);
		this.mode.value = index;
	}

	get halo(): number {
		return this.warmth.value;
	}
	set halo(value: number) {
		this.warmth.value = validateNumber('halo', value, fraction);
	}
}

/** Extrusion and court fill share one static mesh. Visibility gates its draw. */
export class CityUniforms implements CityStyle {
	readonly height = uniform(defaults.blockHeight);
	readonly hollow = uniform(Number(defaults.courtyards));
	private shown: boolean = defaults.visible;
	private showPorts: boolean = defaults.ports;

	get visible(): boolean {
		return this.shown;
	}
	set visible(value: boolean) {
		this.shown = checkedSwitch('visible', value);
	}

	get blockHeight(): number {
		return this.height.value;
	}
	set blockHeight(value: number) {
		this.height.value = validateNumber('blockHeight', value, {
			type: 'number',
			min: 0,
			max: floatMax
		});
	}

	get courtyards(): boolean {
		return Boolean(this.hollow.value);
	}
	set courtyards(value: boolean) {
		this.hollow.value = Number(checkedSwitch('courtyards', value));
	}

	get ports(): boolean {
		return this.showPorts;
	}
	set ports(value: boolean) {
		this.showPorts = checkedSwitch('ports', value);
	}
}

const fraction = { type: 'number', min: 0, max: 1 } as const;
const floatMax = (2 - 2 ** -23) * 2 ** 127;

function checkedSwitch(key: string, value: boolean): boolean {
	if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
	return value;
}
