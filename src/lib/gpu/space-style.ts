/** Holds the live switches, volume opacity and section planes of the Space overlay. */

import { positionWorld, uniform } from 'three/tsl';
import type * as THREE from 'three/webgpu';

/** Live appearance of the Space overlay. Switches gate draws, the rest are A8 uniforms. */
export interface SpaceStyle {
	/** Draws the overlay. A hidden overlay skips all three draw calls. */
	visible: boolean;
	/** Draws the cell edges. */
	lattice: boolean;
	/** Draws the outer boundary faces as solid volumes. */
	volumes: boolean;
	/** Draws the shared faces between districts. */
	seamPortals: boolean;
	/** Opacity of the volume draw from transparent to opaque, in [0, 1]. */
	opacity: number;
	/** Keeps world x <= sectionX in meters. Null disables the cut. */
	sectionX: number | null;
	/** Keeps world y <= sectionY in meters. Null disables the cut. */
	sectionY: number | null;
}

/** Startup appearance: everything visible, slightly translucent volumes, no sections. */
export const defaults = {
	visible: true,
	lattice: true,
	volumes: true,
	seamPortals: true,
	opacity: 0.85,
	sectionX: null,
	sectionY: null
} as const;

/** Float values of a section switch uniform. WGSL uniform buffers cannot hold booleans. */
const sectionSwitch = { off: 0, on: 1 } as const;

type DrawSwitch = 'visible' | 'lattice' | 'volumes' | 'seamPortals';

/** Renderer-local uniforms. Materials release their bindings on disposal. No owned textures. */
export class SpaceStyleUniforms implements SpaceStyle {
	/** Volume opacity uniform for the volume material. */
	readonly opacityNode = uniform(defaults.opacity);
	private readonly switches: Record<DrawSwitch, boolean> = {
		visible: defaults.visible,
		lattice: defaults.lattice,
		volumes: defaults.volumes,
		seamPortals: defaults.seamPortals
	};
	private readonly sectionXNode = uniform(0);
	private readonly sectionYNode = uniform(0);
	private readonly sectionXActive = uniform(sectionSwitch.off);
	private readonly sectionYActive = uniform(sectionSwitch.off);

	get visible(): boolean {
		return this.switches.visible;
	}
	set visible(value: boolean) {
		this.switches.visible = checkedSwitch('visible', value);
	}

	get lattice(): boolean {
		return this.switches.lattice;
	}
	set lattice(value: boolean) {
		this.switches.lattice = checkedSwitch('lattice', value);
	}

	get volumes(): boolean {
		return this.switches.volumes;
	}
	set volumes(value: boolean) {
		this.switches.volumes = checkedSwitch('volumes', value);
	}

	get seamPortals(): boolean {
		return this.switches.seamPortals;
	}
	set seamPortals(value: boolean) {
		this.switches.seamPortals = checkedSwitch('seamPortals', value);
	}

	get opacity(): number {
		return this.opacityNode.value;
	}
	set opacity(value: number) {
		if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)
			throw new RangeError('opacity must be in [0, 1]');
		this.opacityNode.value = value;
	}

	get sectionX(): number | null {
		return readSection(this.sectionXNode, this.sectionXActive);
	}
	set sectionX(value: number | null) {
		writeSection('sectionX', value, this.sectionXNode, this.sectionXActive);
	}

	get sectionY(): number | null {
		return readSection(this.sectionYNode, this.sectionYActive);
	}
	set sectionY(value: number | null) {
		writeSection('sectionY', value, this.sectionYNode, this.sectionYActive);
	}

	/** Fragment mask that keeps world points on the near side of both active section planes. */
	sectionMask(): THREE.Node<'bool'> {
		const keepX = this.sectionXActive
			.equal(sectionSwitch.off)
			.or(positionWorld.x.lessThanEqual(this.sectionXNode));
		const keepY = this.sectionYActive
			.equal(sectionSwitch.off)
			.or(positionWorld.y.lessThanEqual(this.sectionYNode));
		return keepX.and(keepY);
	}
}

type ScalarUniform = THREE.UniformNode<'float'>;

function checkedSwitch(property: DrawSwitch, value: boolean): boolean {
	if (typeof value !== 'boolean') throw new RangeError(`${property} must be a boolean`);
	return value;
}

function readSection(plane: ScalarUniform, active: ScalarUniform): number | null {
	return active.value === sectionSwitch.on ? plane.value : null;
}

function writeSection(
	property: string,
	value: number | null,
	plane: ScalarUniform,
	active: ScalarUniform
): void {
	if (value !== null && (typeof value !== 'number' || !Number.isFinite(value)))
		throw new RangeError(`${property} must be a finite number in meters or null`);
	active.value = value === null ? sectionSwitch.off : sectionSwitch.on;
	if (value !== null) plane.value = value;
}
