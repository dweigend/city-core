/** Marched Lambert program of the analytic hull, one per relief field. */

import {
	cameraFar,
	cameraNear,
	cameraPosition,
	cameraViewMatrix,
	context,
	Discard,
	Fn,
	If,
	positionWorld,
	property,
	vec2,
	vec3,
	vec4,
	viewZToPerspectiveDepth
} from 'three/tsl';
import { type DataArrayTexture, MeshLambertNodeMaterial, type Node } from 'three/webgpu';
import type { AnalyticField } from '../../envelope-style-options.ts';
import { createFilletRelief } from './analytic-fillet.ts';
import type { AnalyticInputs, RayFrame, Scalar, Vector } from './analytic-inputs.ts';
import { marchRelief } from './analytic-march.ts';
import { createMengerRelief } from './analytic-menger.ts';
import type { ReliefBuilder } from './analytic-relief.ts';
import { reliefSurface } from './analytic-surface.ts';
import { createTwistRelief } from './analytic-twist.ts';

/** Program builders by the public `analyticField` name; every entry is one pipeline. */
const RELIEF_BUILDERS: Readonly<Record<AnalyticField, ReliefBuilder>> = {
	fillet: createFilletRelief,
	menger: createMengerRelief,
	twist: createTwistRelief
};

/** Lift in meters of the shadow lookup, which leaves the flat proxy of the own building. */
const SHADOW_LIFT = 0.08;

/** Compiles one field into the hull program. Its depth node marches before any shading runs. */
export function createReliefMaterial(
	kind: AnalyticField,
	inputs: AnalyticInputs,
	finish: DataArrayTexture
): MeshLambertNodeMaterial {
	const material = new MeshLambertNodeMaterial({ name: `analytic-${kind}`, allowOverride: false });
	const properties = reliefProperties();
	const { albedo, emission, normal, receiver, light } = properties;
	material.depthNode = Fn(() => {
		const program = RELIEF_BUILDERS[kind](inputs);
		const hit = marchRelief(program, inputs);
		If(hit.isMiss, () => void Discard());
		const place = program.locate(hit);
		const surface = reliefSurface(inputs, place, finish);
		const position = positionWorld
			.add(positionWorld.sub(cameraPosition).normalize().mul(hit.travel))
			.toVar();
		albedo.assign(surface.albedo);
		emission.assign(surface.emission);
		light.assign(vec2(surface.sky, surface.sun));
		normal.assign(worldAxis(program.frame, hit.normal));
		const lift = place.hit.point.z.add(SHADOW_LIFT);
		receiver.assign(position.add(place.chart.outward.mul(lift)));
		const viewZ = cameraViewMatrix.mul(vec4(position, 1)).z;
		return viewZToPerspectiveDepth(viewZ, cameraNear, cameraFar);
	})();
	shadeRelief(material, properties);
	return material;
}

function reliefProperties() {
	const albedo = property('vec3', 'analyticAlbedo');
	const emission = property('vec3', 'analyticEmission');
	const normal = property('vec3', 'analyticNormal');
	const receiver = property('vec3', 'analyticReceiver');
	const light = property('vec2', 'analyticLight');
	return { albedo, emission, normal, receiver, light };
}

function shadeRelief(
	material: MeshLambertNodeMaterial,
	{ albedo, emission, normal, receiver, light }: ReturnType<typeof reliefProperties>
): void {
	material.colorNode = albedo;
	material.emissiveNode = emission;
	material.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz;
	material.aoNode = light.x;
	material.receivedShadowPositionNode = receiver;
	material.receivedShadowNode = Fn(([shadow]: [Scalar]) =>
		shadow.mul(light.y)
	) as unknown as () => Node;
	// Paving returns some indirect light to soffits, as on the meshed concrete.
	material.contextNode = context({ getGI: () => vec3(normal.y.negate().max(0).mul(0.2)) });
}

function worldAxis({ along, up, outward }: RayFrame, local: Vector): Vector {
	return along.mul(local.x).add(up.mul(local.y)).add(outward.mul(local.z)).normalize();
}
