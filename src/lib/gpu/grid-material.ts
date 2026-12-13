/** Shades draped grid edges as cartographic ink with a view-scaled depth clearance. */

import {
	attribute,
	cameraPosition,
	cameraProjectionMatrix,
	cameraWorldMatrix,
	context,
	highpModelViewMatrix,
	mix,
	positionGeometry,
	screenSize,
	select,
	smoothstep,
	transformDirection,
	uniform,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { EDGE_CLASS_ADAPTED, EDGE_CLASS_INTERIOR } from '../sim/grid/edge-classes.ts';
import type { GridDrape } from './grid-drape.ts';
import type { GridStyleUniforms } from './grid-style.ts';
import { minorFade } from './terrain-material.ts';
import type { HorizonView } from './terrain-window.ts';

type Scalar = THREE.Node<'float'>;

/** Pull toward the eye in pixel footprints, per unit of view slope, with a floor in meters. */
const clearance = { pixels: 1, slopePixels: 1, minimum: 0.005, grazingCosine: 0.1 } as const;
/** Water depth in meters at which a submerged line has faded out completely. */
const SUBMERGED_FADE = 0.6;
/** Height of the clip volume in normalized device coordinates. */
const NDC_SPAN = 2;
/** Basis vectors select projection columns: Y scale, and w (0 in perspective, 1 orthographic). */
const projection = { scale: [0, 1, 0, 0], affine: [0, 0, 0, 1] } as const;
/** A camera looks down its negative local Z axis. */
const CAMERA_BACK = [0, 0, 1] as const;

/** A8 uniforms only: heights, camera and style all reach the shader without a buffer upload. */
export function gridMaterial(
	drape: GridDrape,
	style: GridStyleUniforms,
	view?: HorizonView
): THREE.LineBasicNodeMaterial {
	const point = positionGeometry.xz;
	const { heights, gradient } = drape.sample(point);
	const ground = vec3(point.x, heights.x, point.y);
	const { toEye, pixel } = eyeView(ground);
	const pull = pixel.mul(
		viewSlope(gradient, toEye).mul(clearance.slopePixels).add(clearance.pixels)
	);
	const lifted = ground.add(toEye.mul(pull.max(clearance.minimum)));
	const material = new THREE.LineBasicNodeMaterial({
		fog: false,
		toneMapped: false,
		transparent: true,
		depthWrite: false
	});
	// Streaming draws sit at the snapped tile origin, combined with the camera in float64.
	material.positionNode = view ? lifted.sub(uniform(view.pool.origin)) : lifted;
	if (view) material.contextNode = context({ modelViewMatrix: highpModelViewMatrix });
	const ink = varying(classInk(style, pixel));
	const depth = varying(heights.y.sub(heights.x));
	material.colorNode = view ? view.fade(ink.rgb, varying(point), true) : ink.rgb;
	material.opacityNode = ink.a.mul(smoothstep(0, SUBMERGED_FADE, depth).oneMinus());
	return material;
}

/** Parcel-scale lines fade before neighbors merge, like minor contours. Borders and seams stay. */
function classInk(style: GridStyleUniforms, pixel: Scalar): THREE.Node<'vec4'> {
	const edgeClass = attribute('edgeClass', 'float');
	const ink = style.ink(edgeClass);
	const density = pixel.div(attribute('edgeLength', 'float'));
	const sparse = smoothstep(...minorFade, density).oneMinus();
	const detail = edgeClass.equal(EDGE_CLASS_INTERIOR).or(edgeClass.equal(EDGE_CLASS_ADAPTED));
	return vec4(ink.rgb, ink.a.mul(select(detail, sparse, 1)));
}

/** Unit direction toward the eye and the world size of one pixel, for either projection. */
function eyeView(point: THREE.Node<'vec3'>) {
	const orthographic = cameraProjectionMatrix.mul(vec4(...projection.affine)).w;
	const offset = cameraPosition.sub(point);
	const distance = offset.length();
	const backward = transformDirection(vec3(...CAMERA_BACK), cameraWorldMatrix);
	const scale = cameraProjectionMatrix.mul(vec4(...projection.scale)).y;
	return {
		toEye: mix(offset.div(distance), backward, orthographic),
		pixel: mix(distance, 1, orthographic).mul(NDC_SPAN).div(scale.mul(screenSize.y))
	};
}

/** Tangent of the angle between eye ray and triangle normal, bounded at grazing views. */
function viewSlope(gradient: THREE.Node<'vec2'>, toEye: THREE.Node<'vec3'>): Scalar {
	const normal = vec3(gradient.x.negate(), 1, gradient.y.negate()).normalize();
	const facing = normal.dot(toEye).abs().max(clearance.grazingCosine);
	return facing.mul(facing).oneMinus().max(0).sqrt().div(facing);
}
