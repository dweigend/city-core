/** Lays the `surfaces` of one Envelope over a mesh grammar, keyed by `MaterialRole` names (A8). */

import { clamp, float, int, round, select, uint, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { evaluateSurfacePattern } from '../envelope-pattern.ts';
import { FinishTable } from '../finish-table.ts';
import { meta } from './facade-shading.ts';

/** Fixed role, or the role channel of the fragment. */
type Role = MaterialRole | Node<'float'>;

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

	/** @param slot - Role that styles the fragment; defaults to its own `matMeta.x`. */
	constructor(readonly slot: Node<'float'> = meta.x) {}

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
		return this.hasFinish(this.slot);
	}

	/**
	 * Authored finish of the fragment's own role.
	 *
	 * @param metric - Surface coordinates in meters.
	 * @param plain - Authored color under the relief of the grammar, kept unless the finish brings
	 * its own pattern.
	 */
	surface(metric: Node<'vec2'>, plain?: Node<'vec3'>): FinishChannels {
		const slot = int(round(this.slot));
		const optics = this.table.surfaces.element(slot);
		const pattern = evaluateSurfacePattern(metric, this.table.patterns.element(slot));
		const patterned = this.table.colors.element(slot).rgb.mul(pattern.shade);
		const isPlain = this.table.patterns.element(slot).x.lessThan(0.5);
		return {
			color: plain ? select(isPlain, plain, patterned) : patterned,
			roughness: clamp(optics.x.add(pattern.roughnessDelta), 0.05, 1),
			metalness: optics.y
		};
	}

	/** Authored color of `role` times `shade`, or the grammar's `fallback`. */
	tint(role: Role, fallback: Node<'vec3'>, shade: Node<'float'> | number = 1): Node<'vec3'> {
		const { rgb } = this.table.colors.element(indexOf(role));
		return select(this.hasFinish(role), rgb.mul(shade), fallback);
	}

	/** Replaces the albedo and optics of `role` without a pattern and keeps every other channel. */
	over<Channels extends FinishChannels>(role: MaterialRole, base: Channels): Channels {
		const optics = this.table.surfaces.element(indexOf(role));
		const pick = (own: Node<'float'>, fallback: Node<'float'>) =>
			select(this.hasFinish(role), own, float(fallback));
		return {
			...base,
			color: this.tint(role, base.color),
			roughness: pick(optics.x, base.roughness),
			metalness: pick(optics.y, base.metalness)
		};
	}

	private hasFinish(role: Role): Node<'bool'> {
		return this.authored
			.shiftRight(uint(indexOf(role)))
			.bitAnd(uint(1))
			.equal(uint(1));
	}
}

function indexOf(role: Role): Node<'int'> {
	return typeof role === 'number' ? int(role) : int(round(role));
}
