/** Annual sunlight and wind-driven rain on walls, decks and free ground. */

import type { Vec3 } from '../../ports.ts';
import type { SiteClimate } from '../contracts/cohort.ts';
import { pointAbove, reliefReach } from '../contracts/ground-relief.ts';
import { ringDistance } from '../contracts/ring-geometry.ts';
import { createSurfaceField, type SurfaceField } from '../contracts/surface-field.ts';
import {
	type FloraSurfaces,
	masonryToWorld,
	type Occluder,
	type PlantingSurface,
	type SurfaceFrame,
	type SurfaceLink,
	surfaceToWorld,
	type WallSurface
} from '../contracts/surfaces.ts';
import type { SurfaceExposure } from './hydrology-types.ts';
import {
	annualSunDirections,
	isEnclosed,
	RayBundle,
	type ShadeCaster,
	type SurfaceBounds,
	shadeCasters,
	sunlightAt
} from './sunlight.ts';

/** Raster pitch in meters of all exposure and water fields. */
export const HYDROLOGY_CELL = 0.25;
/** Fall speed of rain in m/s. */
const RAIN_FALL_SPEED = 5.2;
/** Share of the wind speed that drives rain against a facing wall. */
const WALL_CATCH = (2 / 9) * 0.28;
/** Rain that still reaches a covered deck. */
const COVERED_RAIN = 0.15;
/** Distance of the sample points off the surface in meters. */
const RAY_LIFT = 0.08;
const UP: Vec3 = [0, 1, 0];

interface Overhang {
	readonly u0: number;
	readonly u1: number;
	/** Height in meters below the wall top that stays dry in the mean wind. */
	readonly shelter: number;
}

/** Exposure of every wall and deck by surface key. */
export function computeExposure(
	surfaces: FloraSurfaces,
	climate: SiteClimate
): ReadonlyMap<string, SurfaceExposure> {
	const sun = annualSunDirections(climate.latitudeDeg);
	const overhangs = Map.groupBy(
		surfaces.links.filter(({ kind }) => kind === 'overhang'),
		({ toKey }) => toKey
	);
	const { walls, decks, grounds, occluders } = surfaces;
	const casters = shadeCasters(occluders);
	const wallEntries = walls.map((wall) => {
		const lit = sunSampler(wall, boundsOf(wall, wall.width, wall.height), sun, casters);
		return [wall.key, wallExposure(wall, lit, overhangs.get(wall.key) ?? [], climate)] as const;
	});
	// Callers outside the type check may still omit `grounds`.
	const deckEntries = [...decks, ...(grounds ?? [])].map((deck) => {
		const bounds = boundsOf(deck, deck.width, deck.depth, reliefReach(deck));
		const lit = sunSampler(deck, bounds, sun, casters);
		const sky = new RayBundle(UP, bounds, casters);
		const near = occludersNear(bounds, casters);
		const isCovered = (at: Vec3) => isEnclosed(at, near) || sky.isBlocked(at[0], at[1], at[2]);
		return [deck.key, deckExposure(deck, lit, isCovered)] as const;
	});
	return new Map([...wallEntries, ...deckEntries]);
}

/** Mean annual sunlight as a function of a world point just above one surface. */
function sunSampler(
	{ w }: SurfaceFrame,
	bounds: SurfaceBounds,
	sun: readonly Vec3[],
	casters: readonly ShadeCaster[]
): (at: Vec3) => number {
	const rays = sun.map((toSun) => new RayBundle(toSun, bounds, casters));
	const near = occludersNear(bounds, casters);
	const facings = sun.map((toSun) => w[0] * toSun[0] + w[1] * toSun[1] + w[2] * toSun[2]);
	return (at) => (isEnclosed(at, near) ? 0 : sunlightAt(at, facings, rays));
}

/** Prisms whose footprint reaches the bounds. Only these can enclose a point of the surface. */
function occludersNear(
	{ center: [x, , z], radius }: SurfaceBounds,
	casters: readonly ShadeCaster[]
): Occluder[] {
	return casters.flatMap(({ occluder, center, radius: size }) => {
		const isFar = Math.max(Math.abs(center[0] - x), Math.abs(center[2] - z)) > radius + size;
		return !isFar && ringDistance(occluder.ring, x, z) < radius ? [occluder] : [];
	});
}

function wallExposure(
	wall: WallSurface,
	sunAt: (at: Vec3) => number,
	links: readonly SurfaceLink[],
	{ rainFromDeg, windSpeedMs }: SiteClimate
): SurfaceExposure {
	const angle = (rainFromDeg * Math.PI) / 180;
	const facing = Math.max(0, wall.w[0] * Math.cos(angle) + wall.w[2] * Math.sin(angle));
	const caught = Math.min(1, WALL_CATCH * windSpeedMs * facing);
	const overhangs = links.map(({ u0, u1, projection }): Overhang => {
		return { u0, u1, shelter: (projection * RAIN_FALL_SPEED) / Math.max(0.8, windSpeedMs) };
	});
	const field = () => createSurfaceField(wall.key, wall.width, wall.height, HYDROLOGY_CELL);
	return {
		sunlight: fillCells(field(), (u, v) => sunAt(masonryToWorld(wall, u, v, RAY_LIFT))),
		rain: fillCells(field(), (u, v) => caught * (1 - shelterAt(u, wall.height - v, overhangs)))
	};
}

function deckExposure(
	deck: PlantingSurface,
	sunAt: (at: Vec3) => number,
	isCovered: (at: Vec3) => boolean
): SurfaceExposure {
	const field = () => createSurfaceField(deck.key, deck.width, deck.depth, HYDROLOGY_CELL);
	const at = (u: number, v: number) => pointAbove(deck, u, v, RAY_LIFT);
	return {
		sunlight: fillCells(field(), (u, v) => sunAt(at(u, v))),
		rain: fillCells(field(), (u, v) => (isCovered(at(u, v)) ? COVERED_RAIN : 1))
	};
}

/** Writes one value per cell center. */
function fillCells(field: SurfaceField, valueAt: (u: number, v: number) => number): SurfaceField {
	const { cols, rows, width, height, data } = field;
	for (let i = 0; i < data.length; i++) {
		const u = (((i % cols) + 0.5) / cols) * width;
		const v = ((Math.floor(i / cols) + 0.5) / rows) * height;
		data[i] = valueAt(u, v);
	}
	return field;
}

/** Dry share in [0, 1] below an overhang. */
function shelterAt(u: number, belowTop: number, overhangs: readonly Overhang[]): number {
	let share = 0;
	for (const { u0, u1, shelter } of overhangs) {
		if (u < u0 || u > u1 || belowTop >= shelter) continue;
		share = Math.max(share, 1 - belowTop / Math.max(0.15, shelter));
	}
	return share;
}

/** `reach` is the largest distance of the surface from its plane in meters. */
function boundsOf(frame: SurfaceFrame, width: number, height: number, reach = 0): SurfaceBounds {
	return {
		center: surfaceToWorld(frame, width / 2, height / 2, 0),
		radius: Math.hypot(width, height) / 2 + 0.5 + reach
	};
}
