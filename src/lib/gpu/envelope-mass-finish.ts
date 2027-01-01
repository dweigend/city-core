/** Finish of a closed Envelope volume: `Roof` on its top caps, `Wall` elsewhere. Live uniforms (A8). */

import {
	attribute,
	float,
	mix,
	normalGeometry,
	positionGeometry,
	select,
	vec2,
	vec3
} from 'three/tsl';
import { Color, type MeshStandardNodeMaterial } from 'three/webgpu';
import type { Palette } from '../sim/envelope/grammar-rules.ts';
import { createEnvelopeMaterial } from './envelope-material.ts';
import { INSTANCE_TONE } from './facades/facade-shading.ts';
import { FinishTable } from './finish-table.ts';

/** Color of a volume without an authored finish. */
export const MASS_COLOR = 0xd8cfc4;

/** Slots of the finish table. Slot 0 would bypass the table. */
const wallSlot = 1;
const roofSlot = 2;
/** Normals at least this vertical belong to a cap. */
const capNormal = 0.999;
/** Keeps the tangent of a horizontal cap finite. */
const minHorizontal = 1e-6;
/** Brightness at placement tone 0 and 1. */
const toneRange = [0.86, 1.14] as const;

/** Solid material of one volume with its own finish table. */
export class MassFinish {
	readonly material: MeshStandardNodeMaterial;
	private readonly table = new FinishTable(3);

	/** Builds the material once. An `instanced` one also reads the tone of each placement. */
	constructor(instanced = false) {
		const { x, y, z } = positionGeometry;
		// Meters along the wall: the horizontal tangent keeps the pattern scale at every wall angle.
		const across = normalGeometry.xz;
		const tangent = vec2(across.y, across.x.negate()).div(across.length().max(minHorizontal));
		const isCap = normalGeometry.y.abs().greaterThan(capNormal);
		const tone = instanced ? attribute<'float'>(INSTANCE_TONE, 'float') : float(-1);
		this.material = createEnvelopeMaterial(this.table, {
			slot: select(normalGeometry.y.greaterThan(capNormal), float(roofSlot), float(wallSlot)),
			fallback: vec3(...new Color(MASS_COLOR).toArray()),
			shade: select(tone.lessThan(0), float(1), mix(...toneRange, tone)),
			uv: select(isCap, vec2(x, z), vec2(vec2(x, z).dot(tangent), y))
		});
		// A volume has no inside to show, so opacity and perforation stay solid.
		this.material.opacityNode = null;
		this.material.alphaTest = 0;
		this.material.flatShading = true;
		this.write({});
	}

	/** Writes `Wall` and `Roof` as uniforms. A missing `Roof` takes `Wall`. */
	write({ Wall = { color: MASS_COLOR }, Roof = Wall }: Palette): void {
		this.table.write(wallSlot, Wall);
		this.table.write(roofSlot, Roof);
	}

	/** Releases the material; repeated calls are harmless. */
	dispose(): void {
		this.material.dispose();
	}
}
