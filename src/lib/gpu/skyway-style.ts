/** Live A8 appearance controls for the Skyways overlay: switches, uniforms, and section cut. */

import { positionWorld, uniform } from 'three/tsl';
import type * as THREE from 'three/webgpu';
import { validateNumber } from '../sim/value-validation.ts';

const colorModes = ['material', 'grade', 'load', 'layer'] as const;

/** A8 display controls for elevated skyways, internal core markers, and docking port plates. */
export interface SkywaysStyle {
	/** Draw skyways overlay. Hiding skips all skyway draws without releasing buffers. */
	visible: boolean;
	/** Deck opacity in [0, 1]. */
	opacity: number;
	/** Live shading mode: architectural material, slope grade, live link load, or child layer. */
	colorMode: (typeof colorModes)[number];
	/** Horizontal world-Y section cut in meters (keeps y <= sectionY), or null to disable. */
	sectionY: number | null;
	/** Draw internal vertical core rings where steep rises resolved via 'needs-core'. */
	cores: boolean;
	/** Draw directional docking port plates for City and Paths ports. */
	ports: boolean;
}

/** Startup Skyways appearance: opaque architectural decks, visible cores, no section cut. */
export const defaults = {
	visible: true,
	opacity: 1,
	colorMode: 'material',
	sectionY: null,
	cores: true,
	ports: false
} as const;

const sectionSwitch = { off: 0, on: 1 } as const;
const fraction = { type: 'number', min: 0, max: 1 } as const;

/** Renderer-local Skyways uniforms and draw switches. Zero geometry rebuilds on any edit (A8). */
export class SkywaysUniforms implements SkywaysStyle {
	readonly opacityNode = uniform(defaults.opacity);
	readonly modeNode = uniform(colorModes.indexOf(defaults.colorMode), 'int');
	private readonly sectionYNode = uniform(0);
	private readonly sectionYActive = uniform(sectionSwitch.off);
	private shown: boolean = defaults.visible;
	private showCores: boolean = defaults.cores;
	private showPorts: boolean = defaults.ports;

	get visible(): boolean {
		return this.shown;
	}
	set visible(value: boolean) {
		this.shown = checkedSwitch('visible', value);
	}

	get opacity(): number {
		return this.opacityNode.value;
	}
	set opacity(value: number) {
		this.opacityNode.value = validateNumber('opacity', value, fraction);
	}

	get colorMode(): SkywaysStyle['colorMode'] {
		return colorModes[this.modeNode.value];
	}
	set colorMode(value: SkywaysStyle['colorMode']) {
		const index = colorModes.indexOf(value);
		if (index < 0) throw new RangeError(`colorMode must be one of ${colorModes.join(', ')}`);
		this.modeNode.value = index;
	}

	get sectionY(): number | null {
		return this.sectionYActive.value === sectionSwitch.on ? this.sectionYNode.value : null;
	}
	set sectionY(value: number | null) {
		if (value !== null && (typeof value !== 'number' || !Number.isFinite(value)))
			throw new RangeError('sectionY must be a finite number in meters or null');
		this.sectionYActive.value = value === null ? sectionSwitch.off : sectionSwitch.on;
		if (value !== null) this.sectionYNode.value = value;
	}

	get cores(): boolean {
		return this.showCores;
	}
	set cores(value: boolean) {
		this.showCores = checkedSwitch('cores', value);
	}

	get ports(): boolean {
		return this.showPorts;
	}
	set ports(value: boolean) {
		this.showPorts = checkedSwitch('ports', value);
	}

	/** Fragment mask keeping world points at or below sectionY when the cut is active. */
	sectionMask(): THREE.Node<'bool'> {
		return this.sectionYActive
			.equal(sectionSwitch.off)
			.or(positionWorld.y.lessThanEqual(this.sectionYNode));
	}
}

function checkedSwitch(key: string, value: boolean): boolean {
	if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
	return value;
}
