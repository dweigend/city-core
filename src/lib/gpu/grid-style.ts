/** Holds the live opacity uniforms and cartographic ink palette of the grid overlay. */

import { uniform, uniformArray, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
	EDGE_CLASS_ADAPTED,
	EDGE_CLASS_BORDER,
	EDGE_CLASS_INTERIOR,
	EDGE_CLASS_SEAM
} from '../sim/grid/edge-classes.ts';

/** Live appearance of the grid overlay. A8 opacities are uniforms. Visibility gates the draw. */
export interface GridStyle {
	/** Draws the overlay. A hidden overlay skips its draw call. */
	visible: boolean;
	/** Opacity of every line from transparent to opaque, in [0, 1]. */
	opacity: number;
	/** Outer borders, authored gaps and clipped shorelines, in [0, 1]. */
	borderOpacity: number;
	/** Seams between districts, in [0, 1]. */
	seamOpacity: number;
	/** Parcel lines inside a district, in [0, 1]. */
	interiorOpacity: number;
	/** Edges moved by shore or slope adaptation, in [0, 1]. */
	adaptedOpacity: number;
}

/** sRGB inks tuned against the terrain relief palette, and startup opacities. */
export const defaults = {
	visible: true,
	opacity: 1,
	border: { ink: 0x302d28, opacity: 1 },
	seam: { ink: 0x8c2f3c, opacity: 0.9 },
	interior: { ink: 0x4d483f, opacity: 0.55 },
	adapted: { ink: 0x9a5a2c, opacity: 0.7 }
} as const;

/** Renderer-local uniforms. Materials release their bindings on disposal. No owned textures. */
export class GridStyleUniforms implements GridStyle {
	private readonly palette = uniformArray<'color'>(
		byEdgeClass(
			new THREE.Color(defaults.border.ink),
			new THREE.Color(defaults.seam.ink),
			new THREE.Color(defaults.interior.ink),
			new THREE.Color(defaults.adapted.ink)
		),
		'color'
	);
	private shown: boolean = defaults.visible;
	private readonly overall = uniform(defaults.opacity);
	private readonly classOpacity = byEdgeClass<number>(
		defaults.border.opacity,
		defaults.seam.opacity,
		defaults.interior.opacity,
		defaults.adapted.opacity
	);
	private readonly classes = uniformArray<'float'>(this.classOpacity, 'float');

	get visible(): boolean {
		return this.shown;
	}
	set visible(value: boolean) {
		if (typeof value !== 'boolean') throw new RangeError('visible must be a boolean');
		this.shown = value;
	}

	get opacity(): number {
		return this.overall.value;
	}
	set opacity(value: number) {
		this.overall.value = checkedOpacity('opacity', value);
	}

	get borderOpacity(): number {
		return this.classOpacity[EDGE_CLASS_BORDER];
	}
	set borderOpacity(value: number) {
		this.classOpacity[EDGE_CLASS_BORDER] = checkedOpacity('borderOpacity', value);
	}

	get seamOpacity(): number {
		return this.classOpacity[EDGE_CLASS_SEAM];
	}
	set seamOpacity(value: number) {
		this.classOpacity[EDGE_CLASS_SEAM] = checkedOpacity('seamOpacity', value);
	}

	get interiorOpacity(): number {
		return this.classOpacity[EDGE_CLASS_INTERIOR];
	}
	set interiorOpacity(value: number) {
		this.classOpacity[EDGE_CLASS_INTERIOR] = checkedOpacity('interiorOpacity', value);
	}

	get adaptedOpacity(): number {
		return this.classOpacity[EDGE_CLASS_ADAPTED];
	}
	set adaptedOpacity(value: number) {
		this.classOpacity[EDGE_CLASS_ADAPTED] = checkedOpacity('adaptedOpacity', value);
	}

	/** Linear ink in rgb and the live opacity in a for a per-vertex EDGE_CLASS value. */
	ink(edgeClass: THREE.Node<'float'>): THREE.Node<'vec4'> {
		const index = edgeClass.toInt();
		return vec4(this.palette.element(index), this.classes.element(index).mul(this.overall));
	}
}

/** Orders one value per class by its EDGE_CLASS index. */
function byEdgeClass<Value>(border: Value, seam: Value, interior: Value, adapted: Value): Value[] {
	const values: Value[] = [];
	values[EDGE_CLASS_BORDER] = border;
	values[EDGE_CLASS_SEAM] = seam;
	values[EDGE_CLASS_INTERIOR] = interior;
	values[EDGE_CLASS_ADAPTED] = adapted;
	return values;
}

function checkedOpacity(property: string, value: number): number {
	if (!Number.isFinite(value) || value < 0 || value > 1)
		throw new RangeError(`${property} must be in [0, 1]`);
	return value;
}
