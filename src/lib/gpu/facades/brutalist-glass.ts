/** Opaque Brutalist panes with a reflected horizon and deterministic warm interior light. */

import {
	cameraPosition,
	dot,
	Fn,
	mix,
	normalWorldGeometry,
	positionWorld,
	uv,
	varying,
	vec3
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { meta } from './facade-shading.ts';

type Scalar = Node<'float'>;

/** Shared linear-radiance pane shading for standalone panes and merged instance streams. */
export function brutalistGlassColor(glow: Scalar): Node<'vec3'> {
	const ray = varying(cameraPosition.sub(positionWorld), 'brutalistPaneRay');
	const view = ray.normalize().toVar();
	const normal = varying(normalWorldGeometry, 'brutalistPaneNormal');
	const facing = dot(normal, view).max(0).toVar();
	const grazing = facing.oneMinus().toVar();
	const squared = grazing.mul(grazing).toVar();
	const fresnel = squared.mul(squared).mul(grazing).mul(0.96).add(0.04);
	const horizon = view.y.mul(-3.2).add(0.48).clamp();
	const reflected = mix(vec3(0.063, 0.073, 0.08), vec3(0.26, 0.3, 0.35), horizon);
	return mix(interior(glow, view.y, facing), reflected, fresnel);
}

/** Creates an opaque pane sharing the caller's live A8 glow fraction in [0, 0.3]. */
export function createBrutalistGlass(glow: Scalar): MeshBasicNodeMaterial {
	const material = new MeshBasicNodeMaterial({ name: 'brutalist-glass' });
	material.lights = false;
	material.colorNode = Fn(({ material }) => {
		if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
		return brutalistGlassColor(glow);
	})();
	return material;
}

function interior(glow: Scalar, rayY: Scalar, facing: Scalar): Node<'vec3'> {
	const storey = uv().y.toVar();
	const phase = storey.fract().toVar();
	const floorClearance = rayY.lessThan(0).select(phase.oneMinus(), phase);
	const pitch = meta.z.mul(-0.035).add(1.3);
	const depth = facing.mul(floorClearance).mul(pitch.sub(rayY.abs()));
	const shade = depth.clamp().mul(0.38).add(0.53);
	const group = storey.floor().mul(0.1).add(meta.w).fract();
	// Approximate 3000 K in linear RGB, added over a neutral unlit interior.
	const lit = glow.greaterThan(group).toFloat();
	const room = vec3(0.025, 0.026, 0.025).add(vec3(0.092, 0.041, 0.017).mul(lit));
	return room.mul(shade);
}
