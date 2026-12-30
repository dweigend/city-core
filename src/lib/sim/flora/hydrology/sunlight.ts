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

/** Parallel rays toward one sky direction, with only the prisms that can block them. */
export class RayBundle {
	private readonly sides: Float64Array;
	private readonly bases: readonly Occluder[];

	/** Packs all occluders between the bounds and the sky. `toward` is a unit vector that points up. */
	constructor(
		readonly toward: Vec3,
		bounds: SurfaceBounds,
		occluders: readonly Occluder[]
	) {
		const between = occluders.filter((occluder) => isBetween(bounds, toward, occluder));
		this.sides = Float64Array.from(between.flatMap(packSides));
		this.bases = between.filter(({ bottomY }) => bottomY > bounds.center[1] - bounds.radius);
	}

	/** True when a prism lies between a point outside of it and the sky. */
	isBlocked(x: number, y: number, z: number): boolean {
		return this.hitsSide(x, y, z) || this.bases.some((base) => this.hitsBase(base, x, y, z));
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
function isBetween({ center, radius }: SurfaceBounds, toward: Vec3, occluder: Occluder): boolean {
	const { ring, bottomY, topY } = occluder;
	const xs = ring.map(([x]) => x);
	const zs = ring.map(([, z]) => z);
	const low = [Math.min(...xs), bottomY, Math.min(...zs)];
	const high = [Math.max(...xs), topY, Math.max(...zs)];
	const offset = low.map((value, axis) => (value + high[axis]) / 2 - center[axis]);
	const reach = radius + Math.hypot(...low.map((value, axis) => high[axis] - value)) / 2;
	const along = offset[0] * toward[0] + offset[1] * toward[1] + offset[2] * toward[2];
	const across = Math.hypot(...offset.map((value, axis) => value - along * toward[axis]));
	return along > -reach && across < reach;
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
