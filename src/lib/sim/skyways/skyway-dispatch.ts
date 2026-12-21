/** Resolves upstream dependencies and dispatches one Skyways layer spec to its pattern builder. */

import { City } from '../city/city.ts';
import type { CityNode } from '../city-node.ts';
import { findSceneChild } from '../city-scene.ts';
import { Paths, planning } from '../paths/paths.ts';
import { Space } from '../space/space.ts';
import { findSceneTerrain } from '../terrain/terrain.ts';
import type { SkywayWorldIndex } from './clearance-world.ts';
import { buildGalleryLayer } from './pattern-gallery.ts';
import { buildRequestsLayer } from './pattern-requests.ts';
import { buildSpineLayer } from './pattern-spine.ts';
import { buildSpiralLayer } from './pattern-spiral.ts';
import { buildTagsLayer } from './pattern-tags.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywayLayerPlan, SkywayLayerSpec, SkywayUpstream } from './skyway-plan.ts';

/** Resolves sibling City, Paths, Terrain, and optional Space snapshots for a root Skyways node. */
export function resolveSkywayUpstream(root: CityNode): SkywayUpstream | undefined {
	const siblings = root.parent?.children;
	const city = siblings?.find((n) => n instanceof City) ?? findSceneChild(root, City);
	const paths = siblings?.find((n) => n instanceof Paths) ?? findSceneChild(root, Paths);
	if (!city || !paths) return undefined;
	const terrain = findSceneTerrain(root);
	const space = siblings?.find((n) => n instanceof Space) ?? findSceneChild(root, Space);
	return {
		city: city.snapshot,
		pathPlan: paths.plan,
		surface: terrain?.currentSurface() ?? paths[planning].base.routes.source.surface,
		halfWorld: terrain ? terrain.size * 0.5 : Infinity,
		floorHeight: space?.floorHeight ?? city.massing?.floorHeight ?? 4,
		space,
		spaceComplex: space?.complex
	};
}

/** Evaluates one layer using its authored pattern, updating reservations in place. */
export function buildSkywayLayer(
	world: SkywayWorldIndex,
	upstream: SkywayUpstream,
	spec: SkywayLayerSpec,
	revision: number,
	reservations: SkywayReservations
): SkywayLayerPlan {
	if (spec.inputs.pattern === 'tags') {
		return buildTagsLayer(
			world,
			spec.key,
			revision,
			spec.inputs,
			upstream.floorHeight,
			reservations
		);
	}
	if (spec.inputs.pattern === 'gallery') {
		return buildGalleryLayer(
			world,
			spec.key,
			revision,
			spec.inputs,
			upstream.floorHeight,
			reservations
		);
	}
	if (spec.inputs.pattern === 'spine') {
		return buildSpineLayer(world, upstream, spec.key, revision, spec.inputs, reservations);
	}
	if (spec.inputs.pattern === 'spiral') {
		return buildSpiralLayer(world, upstream, spec.key, revision, spec.inputs, reservations);
	}
	return buildRequestsLayer(world, spec.key, revision, spec.inputs, reservations);
}
