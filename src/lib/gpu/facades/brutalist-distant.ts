/** Filters recessed Brutalist bay coverage on authored public LOD 2 walls. */

import { Fn, float, fwidth, mix, smoothstep, uv, varying, vec2, vec3 } from 'three/tsl';
import { BackSide, MeshLambertNodeMaterial, type Node } from 'three/webgpu';
import { MaterialRole } from '../../sim/grammars/index.ts';
import { type FacadeShadingContext, isRole, meta } from './facade-shading.ts';
import { periodicCover } from './facade-surface.ts';

type Scalar = Node<'float'>;

/** Live uniforms that shape the unresolved windows; `glass` is 0 opaque or 1 mixed. */
interface DistantUniforms {
	readonly solid: Scalar;
	readonly glass: Scalar;
}

/** Creates the LOD 2 material; its albedo, solid share and glazing update through live A8 uniforms. */
export function createBrutalistDistant(
	mineral: Node<'vec3'>,
	{ solid, glass }: DistantUniforms,
	context?: FacadeShadingContext
): MeshLambertNodeMaterial {
	const material = new MeshLambertNodeMaterial({ name: 'brutalist-distant', shadowSide: BackSide });
	material.aoNode = meta.y.oneMinus();
	material.receivedShadowPositionNode = context?.shadowReceiver.positionNode() ?? null;
	material.colorNode = Fn(({ material }) => {
		if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
		const coverage = bayCoverage(solid);
		const toned = mineral.mul(mix(float(1), mix(0.34, 0.52, glass), coverage));
		return isRole(MaterialRole.glass).select(
			mix(vec3(0.037, 0.046, 0.055), vec3(0.13, 0.155, 0.18), glass),
			toned
		);
	})();
	return material;
}

function bayCoverage(solid: Scalar): Scalar {
	const chart = uv();
	const phase = varying(vec2(chart.x.div(meta.z.max(0.1)), chart.y), 'brutalistBay');
	const pixel = fwidth(phase).toVar();
	const opening = float(0.91).sub(solid.mul(0.69)).toVar();
	const start = float(0.5).sub(opening.mul(0.5));
	const across = periodicCover(phase.x, pixel.x, start, opening);
	const up = periodicCover(phase.y, pixel.y, float(0.235), float(0.53));
	const border = chart.x.min(meta.w.sub(chart.x));
	const publicWall = isRole(MaterialRole.wall).and(meta.z.greaterThan(0));
	return publicWall.select(across.mul(up).mul(smoothstep(0.65, 1.45, border)), float(0));
}
