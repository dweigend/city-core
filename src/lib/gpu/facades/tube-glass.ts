/** Tube glazing: diffuse and capsule panes, clear panes before a room, and unresolved far walls. */

import * as tsl from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { TUBE_SURFACE as Surface } from '../../sim/grammars/tube/index.ts';
import { meta, write } from './facade-shading.ts';
import type { RoleFinishes } from './role-finishes.ts';
import { seam, surface, type TubeChannels, wave } from './tube-patterns.ts';

const { color, float, If, mix, normalViewGeometry, positionViewDirection } = tsl;
const { smoothstep, uv, vec3 } = tsl;
type Scalar = Node<'float'>;
type Pixel = Node<'vec2'>;

/** Live uniforms of all glazing. */
export interface Panes {
	readonly glow: Scalar;
	/** Authored `glass` recolors every pane; mullions, rooms and lamps keep their light. */
	readonly finishes: RoleFinishes;
}

const sky = normalViewGeometry.dot(positionViewDirection).abs().saturate().oneMinus().pow(2.6);

/** Milky panes that spread their light; `rib` in [-1, 1] is the flute under the fragment. */
export function diffuseGlass(out: TubeChannels, { glow, finishes }: Panes, rib: Scalar) {
	const milk = finishes.tint(MaterialRole.glass, color(0xd7e9e3).rgb).mul(rib.mul(0.13).add(0.93));
	write(out, { color: milk, emission: milk.mul(glow.mul(0.32).add(0.11)), roughness: 0.38 });
}

/** Near panes: fluted, capsule or clear with a room behind. `width` is the UV derivative. */
export function glazing(out: TubeChannels, width: Pixel, panes: Panes) {
	const { glow, finishes } = panes;
	write(out, { roughness: 0.17, metalness: 0.07 });
	If(surface(Surface.fluted), () => diffuseGlass(out, panes, wave(uv().x, width.x, 0.125)))
		.ElseIf(surface(Surface.capsule), () => {
			const rail = seam(uv().x.add(0.5), width.x, 1, 0.055);
			write(out, {
				color: finishes.tint(MaterialRole.glass, mix(color(0x74aeba), color(0xe4fafb), sky)),
				emission: color(0xffbb60).mul(rail.mul(1.7).add(0.18)).mul(glow)
			});
		})
		.Else(() => room(out, width, panes));
	If(finishes.isStyled(), () => {
		const { roughness, metalness } = finishes.surface(uv());
		write(out, { roughness, metalness });
	});
}

// Intersect the inward view ray with the first exit plane of a unit room.
function roomExit() {
	const up = tsl.cameraViewMatrix.mul(tsl.vec4(0, 1, 0, 0)).xyz;
	const inward = positionViewDirection.negate();
	const size = vec3(4.2, 3, 3.6);
	const origin = vec3(uv(), 0).div(size).fract();
	const ray = vec3(
		inward.dot(up.cross(normalViewGeometry)),
		inward.dot(up),
		inward.dot(normalViewGeometry).abs()
	).div(size);
	const remaining = vec3(0.5).sub(origin.sub(0.5).mul(ray.sign()));
	const exit = remaining.div(ray.abs().max(0.00001));
	return origin.add(ray.mul(exit.x.min(exit.y).min(exit.z)));
}

function room(out: TubeChannels, width: Pixel, { glow, finishes }: Panes) {
	const hit = roomExit();
	const slab = smoothstep(0.015, 0.095, hit.y.min(hit.y.oneMinus())).oneMinus();
	const wall = color(0x244652).mul(smoothstep(0.92, 1, hit.z).mul(0.4).add(0.66));
	const interior = mix(wall, mix(color(0x142932), color(0x56717b), hit.y), slab);
	const beam = smoothstep(0.04, 0.115, hit.y.sub(0.82).abs()).oneMinus();
	const strip = smoothstep(0.02, 0.072, hit.z.sub(0.42).abs())
		.oneMinus()
		.mul(hit.y.saturate().pow(12));
	const light = beam
		.max(strip)
		.mul(smoothstep(0.04, 0.36, hit.z))
		.mul(smoothstep(0.39, 0.92, meta.w))
		.mul(glow);
	const mullion = seam(uv().x, width.x, 1.4, 0.023).max(seam(uv().y, width.y, 3, 0.056));
	const reflection = color(0xa6cde6).mul(sky);
	const lamp = color(0xffcc8e).mul(light).mul(sky.oneMinus());
	const pane = finishes.tint(MaterialRole.glass, interior.mul(sky.oneMinus()).add(reflection));
	write(out, {
		color: mix(pane, color(0x14222a), mullion),
		emission: lamp.add(reflection.mul(0.42)).mul(mullion.oneMinus())
	});
}

/** Distant wall, whose UVs count bays and storeys. Only glass and corrugated walls open. */
export function farWall(out: TubeChannels, width: Pixel, panes: Panes) {
	const { glow, finishes } = panes;
	const { x, y } = uv();
	const roll = tsl.hash(x.floor().add(y.floor().mul(173)).add(1000));
	const transom = seam(y.sub(0.085), width.y, 1, 0.095);
	const curtain = seam(x, width.x, 1 / 3, 0.008)
		.max(transom)
		.oneMinus();
	const ribbon = seam(y.sub(0.55), width.y, 1, 0.2).mul(seam(x.sub(0.5), width.x, 1, 0.34));
	const pane = surface(Surface.glass).select(
		curtain,
		surface(Surface.corrugated).select(ribbon, float(0))
	);
	const grille = wave(y, width.y, 0.06).mul(0.27).add(0.46);
	const wall = out.color.mul(surface(Surface.louver).select(grille, float(0.77)));
	const warm = smoothstep(0.55, 0.95, roll).mul(glow).mul(pane).mul(y.fract()).mul(0.34);
	const mirror = mix(color(0x244652), color(0xa6cde6), sky);
	If(surface(Surface.fluted), () => diffuseGlass(out, panes, wave(x, width.x, 0.1))).Else(() =>
		write(out, {
			color: mix(wall, finishes.tint(MaterialRole.glass, mirror), pane),
			emission: color(0xffcc8e).mul(warm),
			roughness: pane.mul(-0.38).add(0.55)
		})
	);
}
