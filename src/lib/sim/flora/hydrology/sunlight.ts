/** Samples the annual sun path and tests rays against building prisms. Source: Spencer, 1971. */

import type { Vec3 } from '../../ports.ts';
import { ringContains } from '../contracts/ring-geometry.ts';
import type { Occluder } from '../contracts/surfaces.ts';

/** Both equinoxes and solstices as days of the year. */
const SUN_DAYS = [80, 172, 265, 355] as const;
const SUN_HOURS = [9.5, 12.5, 15.5] as const;
/** Lowest useful sine of the solar altitude. */
const MIN_ALTITUDE = 0.05;
const MIN_FACING = 0.02;
/** Maps the mean cosine of a fully sunny surface to about 1. */
const SUN_SCALE = 2.2;
/** Distance in meters after which a ray can hit a side. */
const RAY_START = 0.02;
/** Numbers per packed prism side: start x and z, edge x and z, bottom and top elevation. */
const SIDE_STRIDE = 6;

/** Sphere around a surface in world meters. */
export interface SurfaceBounds {
	readonly center: Vec3;
	readonly radius: number;
}

/** Building prism with the sphere around it, measured once and tested against every ray bundle. */
export interface ShadeCaster {
	readonly occluder: Occluder;
	readonly center: Vec3;
	readonly radius: number;
}

/** Measures the bounding spheres of all prisms. */
export function shadeCasters(occluders: readonly Occluder[]): readonly ShadeCaster[] {
	return occluders.map((occluder) => {
		const { ring, bottomY, topY } = occluder;
		const xs = ring.map(([x]) => x);
		const zs = ring.map(([, z]) => z);
		const low = [Math.min(...xs), bottomY, Math.min(...zs)] as const;
		const high = [Math.max(...xs), topY, Math.max(...zs)] as const;
		return {
			occluder,
			center: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2],
			radius: Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2
		};
	});
}

/** Parallel rays toward one sky direction, with only the prisms that can block them. */
export class RayBundle {
	private readonly sides: Float64Array;
	private readonly bases: readonly Occluder[];

	/** Packs all prisms between the bounds and the sky. `toward` is a unit vector that points up. */
	constructor(
		readonly toward: Vec3,
		bounds: SurfaceBounds,
		casters: readonly ShadeCaster[]
	) {
		const between = casters
			.filter((caster) => isBetween(bounds, toward, caster))
			.map(({ occluder }) => occluder);
		this.sides = Float64Array.from(between.flatMap(packSides));
		this.bases = between.filter(({ bottomY }) => bottomY > bounds.center[1] - bounds.radius);
	}

	/** True when a prism lies between a point outside of it and the sky. */
	isBlocked(x: number, y: number, z: number): boolean {
		if (this.hitsSide(x, y, z)) return true;
		for (const base of this.bases) if (this.hitsBase(base, x, y, z)) return true;
		return false;
	}

	private hitsSide(x: number, y: number, z: number): boolean {
		const { sides, toward } = this;
		const dx = toward[0];
		const dy = toward[1];
		const dz = toward[2];
		for (let i = 0; i < sides.length; i += SIDE_STRIDE) {
			const ax = sides[i] - x;
			const az = sides[i + 1] - z;
			const ex = sides[i + 2];
			const ez = sides[i + 3];
			const area = dx * ez - dz * ex;
			const t = (ax * ez - az * ex) / area;
			const share = (ax * dz - az * dx) / area;
			const height = y + dy * t;
			const isInside = share >= 0 && share <= 1 && height >= sides[i + 4] && height <= sides[i + 5];
			if (isInside && t >= RAY_START && Math.abs(area) > 1e-9) return true;
		}
		return false;
	}

	/** Rays from below enter a prism through its base, for example under a cantilever. */
	private hitsBase({ ring, bottomY }: Occluder, x: number, y: number, z: number): boolean {
		if (y >= bottomY) return false;
		const t = (bottomY - y) / this.toward[1];
		return ringContains(ring, x + this.toward[0] * t, z + this.toward[2] * t);
	}
}

/** Unit vectors toward the sun for the sampled days and hours above the horizon. */
export function annualSunDirections(latitudeDeg: number): readonly Vec3[] {
	const latitude = (latitudeDeg * Math.PI) / 180;
	return SUN_DAYS.flatMap((day) =>
		SUN_HOURS.flatMap((hour) => sunDirection(latitude, declination(day), hour))
	);
}

/** Mean annual sunlight in [0, 1] at a point, from the cosine between its normal and each ray. */
export function sunlightAt(
	[x, y, z]: Vec3,
	facings: readonly number[],
	rays: readonly RayBundle[]
): number {
	let sum = 0;
	for (let i = 0; i < rays.length; i++) {
		if (facings[i] > MIN_FACING && !rays[i].isBlocked(x, y, z)) sum += facings[i];
	}
	return Math.min(1, (sum / rays.length) * SUN_SCALE);
}

/** True when a point lies inside a building. */
export function isEnclosed([x, y, z]: Vec3, occluders: readonly Occluder[]): boolean {
	return occluders.some(
		({ ring, bottomY, topY }) => y >= bottomY && y <= topY && ringContains(ring, x, z)
	);
}

/** Drops prisms whose shadow cannot reach the bounds, so large cities stay cheap. */
function isBetween(bounds: SurfaceBounds, toward: Vec3, { center, radius }: ShadeCaster): boolean {
	const x = center[0] - bounds.center[0];
	const y = center[1] - bounds.center[1];
	const z = center[2] - bounds.center[2];
	const reach = bounds.radius + radius;
	const along = x * toward[0] + y * toward[1] + z * toward[2];
	return along > -reach && x * x + y * y + z * z - along * along < reach * reach;
}

function packSides({ ring, bottomY, topY }: Occluder): number[] {
	return ring.flatMap(([x, z], i) => {
		const [nextX, nextZ] = ring[(i + 1) % ring.length];
		return [x, z, nextX - x, nextZ - z, bottomY, topY];
	});
}

/** Solar declination in radians. */
function declination(day: number): number {
	const angle = (2 * Math.PI * (day - 1)) / 365;
	return (
		0.006918 -
		0.399912 * Math.cos(angle) +
		0.070257 * Math.sin(angle) -
		0.006758 * Math.cos(2 * angle)
	);
}

function sunDirection(latitude: number, decl: number, hour: number): Vec3[] {
	const angle = ((hour - 12) * Math.PI) / 12;
	const altitude =
		Math.sin(latitude) * Math.sin(decl) + Math.cos(latitude) * Math.cos(decl) * Math.cos(angle);
	if (altitude <= MIN_ALTITUDE) return [];
	const east = -Math.cos(decl) * Math.sin(angle);
	const south =
		Math.sin(latitude) * Math.cos(decl) * Math.cos(angle) - Math.cos(latitude) * Math.sin(decl);
	const scale = Math.sqrt(1 - altitude * altitude) / Math.hypot(east, south);
	return [[east * scale, altitude, south * scale]];
}
