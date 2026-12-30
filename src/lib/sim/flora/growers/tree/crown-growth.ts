/** Grows the crown of one tree: limbs around the trunks and twigs along the limbs. */

import { CubicBezierCurve3 } from 'three/src/extras/curves/CubicBezierCurve3.js';
import { clamp } from 'three/src/math/MathUtils.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { TreeBranch } from './tree-types.ts';
import type { TreeSprout } from './trunk-growth.ts';

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Tip radius of a limb or twig as a share of its base radius. */
const TAPER = 0.32;

/** Point given by its reach along the branch, sideways offset and rise, all in meters. */
type CurveNode = readonly [reach: number, side: number, rise: number];

/** Limbs spiral up every trunk in the golden angle. */
export function growLimbs(sprout: TreeSprout, trunks: readonly TreeBranch[]): TreeBranch[] {
	const { form, branching, random } = sprout;
	const count = Math.round(form.stems > 1 ? 3 + branching * 2.5 : 5 + branching * 6.5);
	const lowest = 0.42 + form.topBias * 0.26;
	return trunks.flatMap((trunk, parent) => {
		const yaw = random() * TAU;
		return Array.from({ length: count }, (_, i) => {
			const share = i / (count - 1);
			const station = lowest + share * (0.97 - lowest) + (random() - 0.5) * 0.05;
			const jitter = (random() - 0.5) * 0.42 * (0.4 + form.wildness);
			return growLimb(sprout, trunk, {
				...{ parent, share, yaw: yaw + i * GOLDEN_ANGLE + jitter },
				parentStation: clamp(station, lowest, 0.98)
			});
		});
	});
}

/** Twigs alternate along every limb. `firstLimb` is the index of the first limb in the tree. */
export function growTwigs(
	sprout: TreeSprout,
	limbs: readonly TreeBranch[],
	firstLimb: number
): TreeBranch[] {
	const { form, branching, random } = sprout;
	const count = Math.round(2 + branching * (form.stems > 1 ? 2 : 3.5));
	return limbs.flatMap((limb, index) =>
		Array.from({ length: count }, (_, i) => {
			const share = i / (count - 1);
			const parentStation = Math.min(0.98, 0.36 + share * 0.61 + (random() - 0.5) * 0.04);
			const { v0, v3 } = limb.curve;
			const turn = (i % 2 === 0 ? 1 : -1) * (0.45 + 0.55 * (1 - share));
			const yaw = Math.atan2(v3.z - v0.z, v3.x - v0.x) + turn;
			return growTwig(sprout, limb, { parent: firstLimb + index, share, yaw, parentStation });
		})
	);
}

/** Where a branch starts on its parent and which way it leaves. */
interface Attachment {
	readonly parent: number;
	readonly parentStation: number;
	/** Position among its siblings in [0, 1]. */
	readonly share: number;
	readonly yaw: number;
}

function growLimb(sprout: TreeSprout, trunk: TreeBranch, attachment: Attachment): TreeBranch {
	const { slot, form, height, spread, random } = sprout;
	const { parent, parentStation, share, yaw } = attachment;
	const crownWidth = 0.55 + 0.48 * Math.sin((share * 0.85 + 0.15) * Math.PI);
	const reach =
		height *
		0.36 *
		spread *
		crownWidth *
		(1 - form.topBias * 0.35 * share) *
		(0.86 + random() * 0.28);
	const pitch = form.limbPitch * (0.72 + 0.55 * share) + (random() - 0.5) * 0.22 * form.wildness;
	const bend = (0.12 + 0.38 * form.wildness) * reach * (random() < 0.5 ? -1 : 1);
	const direction = new Vector3(
		Math.cos(yaw) + slot.lean[0] * 0.22,
		0,
		Math.sin(yaw) + slot.lean[1] * 0.22
	).normalize();
	const [rise, run] = [Math.sin(pitch) * reach, Math.cos(pitch) * reach];
	const birth = parentStation * trunk.tip * 0.92;
	const baseRadius = Math.max(0.028, radiusAt(trunk, parentStation) * (0.58 - 0.18 * share));
	return {
		curve: branchCurve(trunk.curve.getPoint(parentStation), direction, [
			[run * 0.36, bend * 0.5, rise * 0.48 + reach * 0.12],
			[run * 0.72, -bend * 0.35, rise * 0.88 + reach * 0.06],
			[run, 0, rise]
		]),
		...{ baseRadius, tipRadius: baseRadius * TAPER, depth: 1, parent, parentStation, birth },
		tip: Math.min(0.72, birth + 0.32),
		padRadius: reach * 0.34 * form.padScale,
		phase: random()
	};
}

function growTwig(sprout: TreeSprout, limb: TreeBranch, attachment: Attachment): TreeBranch {
	const { form, height, spread, random } = sprout;
	const { parent, parentStation } = attachment;
	const length = height * (0.14 + 0.08 * spread) * (0.78 + random() * 0.44);
	const yaw = attachment.yaw + (random() - 0.5) * 0.45 * form.wildness;
	const run = length * 0.88;
	const rise = length * (0.44 - form.droop * 0.72);
	const direction = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
	const birth = limb.birth + (limb.tip - limb.birth) * parentStation * 0.94;
	const baseRadius = Math.max(0.014, radiusAt(limb, parentStation) * 0.56);
	return {
		curve: branchCurve(limb.curve.getPoint(parentStation), direction, [
			[run * 0.45, 0, Math.max(0.18, length * 0.32 * (1 - form.droop * 0.4))],
			[run * 0.85, 0, rise * 0.55 + length * 0.14 * (1 - form.droop)],
			[run, 0, rise]
		]),
		...{ baseRadius, tipRadius: baseRadius * TAPER, depth: 2, parent, parentStation, birth },
		tip: Math.min(0.92, birth + 0.24),
		padRadius: length * 0.62 * form.padScale,
		phase: random()
	};
}

function branchCurve(
	start: Vector3,
	direction: Vector3,
	nodes: readonly [CurveNode, CurveNode, CurveNode]
): CubicBezierCurve3 {
	const [first, second, end] = nodes.map(
		([reach, side, rise]) =>
			new Vector3(
				start.x + direction.x * reach - direction.z * side,
				start.y + rise,
				start.z + direction.z * reach + direction.x * side
			)
	);
	return new CubicBezierCurve3(start, first, second, end);
}

function radiusAt({ baseRadius, tipRadius }: TreeBranch, station: number): number {
	return baseRadius + (tipRadius - baseRadius) * station;
}
