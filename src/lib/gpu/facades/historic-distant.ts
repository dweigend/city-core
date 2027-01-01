/** Flat procedural LOD 2 facade cell: arched lights, rails, belt courses and cornice shade. */

import { float, floor, fract, mix, select, smoothstep, uv, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MaterialRole as Role } from '../../sim/grammars/index.ts';
import { meta } from './facade-shading.ts';
import type { MasonryTones } from './historic-masonry.ts';
import type { RoleFinishes } from './role-finishes.ts';

type Scalar = Node<'float'>;

/** Dim pane, mullion and railing tones in linear color. */
const PANE = vec3(0.062, 0.091, 0.13);
const MULLION = vec3(0.21, 0.18, 0.15);
const IRON = vec3(0.022, 0.027, 0.035);
/** Half-width of an opening in its normalized cell. */
const LIGHT_HALF_WIDTH = 0.28;

/**
 * Shades one distant cell; `uv = (baySpan, floorIndex)` and `meta.yzw = (arch, balcony depth,
 * balcony spread)` as written by the historic LOD 2 builder.
 *
 * @param tones - Masonry tone behind the openings and trim of frames and belt courses.
 * @param finishes - Authored finishes that replace those tones, the panes, mullions and rails.
 * @param detail - Live ornament density in [0, 1].
 * @param width - Cell pixel width computed before role branching.
 * @returns Linear albedo.
 */
export function distantCell(
	tones: MasonryTones,
	finishes: RoleFinishes,
	detail: Scalar,
	width: Scalar
): Node<'vec3'> {
	const paint = {
		wall: finishes.tint(Role.wall, tones.tone),
		trim: finishes.tint(Role.trim, tones.trim),
		pane: finishes.tint(Role.glass, PANE),
		mullion: finishes.tint(Role.timber, MULLION),
		iron: finishes.tint(Role.metal, IRON)
	};
	const x = fract(uv().x).sub(0.5).abs();
	const y = fract(uv().y);
	const radius = x.div(LIGHT_HALF_WIDTH).min(1);
	const round = radius.mul(radius).oneMinus().sqrt();
	const profile = mix(round, radius.oneMinus(), smoothstep(0.67, 1, meta.y));
	const head = float(0.84).sub(profile.oneMinus().mul(meta.y).mul(0.43));
	const edge = x.sub(LIGHT_HALF_WIDTH).max(float(0.18).sub(y)).max(y.sub(head));
	const light = smoothstep(width.negate(), width, edge).oneMinus();
	const frame = smoothstep(width.negate(), width, edge.sub(detail.mul(0.055))).oneMinus();
	const mullion = smoothstep(0, width.add(0.018), x).oneMinus().mul(detail);
	const belt = smoothstep(0, 0.085, y).oneMinus();
	const wall = mix(paint.wall, paint.trim, frame.max(belt.mul(0.64)));
	const facade = mix(wall, mix(paint.pane, paint.mullion, mullion), light);
	const railed = mix(facade, paint.iron, railing(x, y, width));
	return railed.mul(smoothstep(0.93, 1, y).mul(-0.2).add(1));
}

/** Balcony rails spread from the accent bay to every bay by `meta.w`, scaled by depth `meta.z`. */
function railing(x: Scalar, y: Scalar, width: Scalar): Scalar {
	const level = floor(uv().y);
	const bay = floor(uv().x);
	const accent = level.equal(1).and(bay.equal(0));
	const odd = fract(level.add(bay).mul(0.5)).greaterThan(0.25);
	const spread = select(odd, smoothstep(0, 0.33, meta.w), smoothstep(0.33, 0.67, meta.w));
	const weight = select(accent, float(1), spread);
	const span = mix(0.36, 0.52, smoothstep(0.67, 1, meta.w));
	const bar = y.sub(0.31).abs().min(y.sub(0.09).abs()).max(x.sub(span));
	const mask = smoothstep(0.018, width.add(0.03), bar).oneMinus();
	return select(level.greaterThan(0), mask.mul(weight).mul(meta.z.mul(2).min(1)), float(0));
}
