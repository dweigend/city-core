/** Lays the `surfaces` of one Envelope over a mesh grammar, keyed by `MaterialRole` names (A8). */

import { clamp, float, int, round, select, uint, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { evaluateSurfacePattern } from '../envelope-pattern.ts';
import { FinishTable } from '../finish-table.ts';
import { meta } from './facade-shading.ts';

/** Physical channels a finish replaces. */
interface FinishChannels {
	/** Linear albedo. */
	readonly color: Node<'vec3'>;
	readonly roughness: Node<'float'>;
	readonly metalness: Node<'float'>;
}

/**
 * Finish table with one slot per material role. Every edit, including adding or removing a role,
 * only writes uniforms. Mesh facades are opaque, so `opacity` and perforation holes do not apply.
 */
export class RoleFinishes {
	private readonly table = new FinishTable(Object.keys(MaterialRole).length);
	/** Bit `role` is set while that role has an authored finish. */
	private readonly authored = uniform(0, 'uint');
	private surfaces?: Palette;

	/** Writes changed finishes. Keys that name no role are ignored. */
	set(surfaces: Palette): void {
		if (surfaces === this.surfaces) return;
		this.surfaces = surfaces;
		let authored = 0;
		for (const [name, role] of Object.entries(MaterialRole)) {
			if (!Object.hasOwn(surfaces, name)) continue;
			this.table.write(role, surfaces[name]);
			authored |= 1 << role;
		}
		this.authored.value = authored;
	}

	/** True where the fragment's own role has an authored finish. */
	isStyled(): Node<'bool'> {
		return this.hasFinish(uint(round(meta.x)));
	}

	/** Authored finish of the fragment's own role. `metric` holds surface coordinates in meters. */
	surface(metric: Node<'vec2'>): FinishChannels {
		const slot = int(round(meta.x));
		const optics = this.table.surfaces.element(slot);
		const pattern = evaluateSurfacePattern(metric, this.table.patterns.element(slot));
		return {
			color: this.table.colors.element(slot).rgb.mul(pattern.shade),
			roughness: clamp(optics.x.add(pattern.roughnessDelta), 0.05, 1),
			metalness: optics.y
		};
	}

	/** Flat authored color of `role`, or the grammar's `fallback`. */
	tint(role: MaterialRole, fallback: Node<'vec3'>): Node<'vec3'> {
		return select(this.hasFinish(uint(role)), this.table.colors.element(role).rgb, fallback);
	}

	/** Replaces the albedo and optics of `role` without a pattern and keeps every other channel. */
	over<Channels extends FinishChannels>(role: MaterialRole, base: Channels): Channels {
		const optics = this.table.surfaces.element(role);
		const pick = (own: Node<'float'>, fallback: Node<'float'>) =>
			select(this.hasFinish(uint(role)), own, float(fallback));
		return {
			...base,
			color: this.tint(role, base.color),
			roughness: pick(optics.x, base.roughness),
			metalness: pick(optics.y, base.metalness)
		};
	}

	private hasFinish(role: Node<'uint'>): Node<'bool'> {
		return this.authored.shiftRight(role).bitAnd(uint(1)).equal(uint(1));
	}
}
