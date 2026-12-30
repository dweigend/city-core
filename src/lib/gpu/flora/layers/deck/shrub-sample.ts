/** Frame on a woody stem of a roof shrub. Stems, leaves and blossoms share it (A5, A8). */

import { select, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { InstanceRows } from '../instance-rows.ts';
import { cantileverOffset } from './cantilever.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

/** Buffers of all stems and of the bodies they bend with. */
export interface ShrubRows {
	/** Four rows per stem, as in `DeckPlan.stems`. */
	readonly stems: InstanceRows;
	/** One row per elastic body: bend in xz, bend share and gust. */
	readonly motion: InstanceRows;
}

/** Bent stem at one share of its grown length. */
export interface ShrubFrame {
	readonly pos: Direction;
	readonly dir: Direction;
	readonly side: Direction;
	readonly out: Direction;
	/** Branching level, `0` for basal stems. */
	readonly depth: Scalar;
	readonly localGrowth: Scalar;
	/** Radius at this share before growth. */
	readonly radius: Scalar;
}

/** Samples `stem` at `share` in [0, 1] of its live length. */
export function sampleShrub(
	{ stems, motion }: ShrubRows,
	growth: Scalar,
	stem: Node<'uint'>,
	share: Scalar
): ShrubFrame {
	const [base, control, tip, form] = [0, 1, 2, 3].map((row) => stems.read(stem, row).toVar());
	const bend = motion.read(form.w.add(0.5).toUint()).toVar();
	const localGrowth = growth.sub(form.z).div(form.z.oneMinus().max(0.12)).clamp().toVar();
	const t = share.mul(localGrowth).clamp().toVar();
	const s = t.oneMinus().toVar();
	const rest = base.xyz
		.mul(s.mul(s))
		.add(control.xyz.mul(s.mul(t).mul(2)))
		.add(tip.xyz.mul(t.mul(t)))
		.toVar();
	const tangent = control.xyz.sub(base.xyz).mul(s).add(tip.xyz.sub(control.xyz).mul(t));
	const height = form.x.max(0.35).toVar();
	const rise = rest.y.sub(tip.w).div(height).clamp(0, 1.35).toVar();
	const tilt = vec3(bend.x, 0, bend.y).mul(rise.mul(0.7));
	const dir = tangent.normalize().add(tilt).normalize().toVar();
	const reference = select(dir.z.abs().lessThan(0.85), vec3(0, 0, 1), vec3(1, 0, 0));
	const side = dir.cross(reference).normalize().toVar();
	return {
		pos: rest.add(cantileverOffset(bend.xy, rise, height)).toVar(),
		dir,
		side,
		out: side.cross(dir).normalize().toVar(),
		depth: form.y,
		localGrowth,
		radius: base.w.mul(share.oneMinus()).add(control.w.mul(share))
	};
}
