/** Dresses all walls: cut courses up close, blank party walls and coded panels at LOD 2. */

import type { ProfileStation } from '../../envelope/volume-profile.ts';
import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { emitCanopy, emitLouvers } from './industrial-appendages.ts';
import { shellQuad, WallCourse, wallUv } from './industrial-courses.ts';
import * as codes from './industrial-mesh.ts';
import { type OpeningPlan, planOpening } from './industrial-opening-plan.ts';
import { emitOpening } from './industrial-openings.ts';
import { distantRise } from './industrial-roof.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { edgeWidth, locate, range } from './industrial-topology.ts';

/** Largest bay count whose packed wall code survives 32-bit interpolation. */
const MAX_CODED_BAYS = 254;

interface CoursePlan {
	readonly course: WallCourse;
	readonly openings: readonly OpeningPlan[];
}

/** Builds all walls and counts the dressed ones with their bays, floors and cut openings. */
export function emitHull(sites: readonly TierSite[]) {
	const walls = sites.flatMap((site) =>
		[...site.tier.edgeRoles.keys()].map((edge) => ({ site, edge, courses: planWall(site, edge) }))
	);
	const [{ members, params }] = sites;
	const courses = walls.flatMap((wall) => wall.courses);
	let louverTop: number | undefined;
	if (params.louvers && members.shows('fixtures')) {
		const glazed = courses.filter(({ openings }) => openings.some(({ fill }) => fill === 'glass'));
		louverTop = Math.max(...glazed.map(({ course }) => course.top));
		walls.sort((a, b) => Math.sign(a.courses.length) - Math.sign(b.courses.length));
	}
	for (const wall of walls) {
		if (!wall.courses.length) emitFlatWall(wall.site, wall.edge);
		for (const plan of wall.courses) emitCourse(plan, louverTop);
	}
	const dressed = walls.filter(({ site, edge }) => site.open.has(edge));
	return {
		walls: dressed.length,
		bays: dressed.reduce((sum, { site, edge }) => sum + site.bays(edge), 0),
		floors: dressed.reduce((sum, { site }) => sum + site.tier.storeys.length - 1, 0),
		openings: courses.reduce((sum, { openings }) => sum + openings.length, 0)
	};
}

/** Courses of a wall that is cut storey by storey. Party walls and distant walls stay whole. */
function planWall(site: TierSite, edge: number): CoursePlan[] {
	if (site.members.lod === 2 || !site.open.has(edge)) return [];
	return range(site.tier.storeys.length - 1).map((storey) => {
		const course = new WallCourse(site, edge, storey);
		const openings = range(course.bays).flatMap((bay) => planOpening(course, bay) ?? []);
		return { course, openings };
	});
}

/** Emits one storey of one wall. The glass of the course below `louverTop` becomes louvers. */
function emitCourse({ course, openings }: CoursePlan, louverTop?: number): void {
	const { site, bays, cladding, ground, top } = course;
	const matching = openings.length === bays && isUniform(openings);
	const joined = site.members.lod === 1 && site.tier.profile.length === 1 && matching;
	const smooth = openings.length ? course.glassNormals() : undefined;
	let start = 0;
	for (const opening of openings) {
		course.strip([start, opening.bay / bays], [0, 1], cladding);
		start = (opening.bay + 1) / bays;
		const louver = top === louverTop && opening.fill === 'glass';
		const plan = louver ? { ...opening, fill: 'louver' as const } : opening;
		emitOpening(plan, joined, smooth);
		if (louver) emitLouvers(plan);
		if (plan.fill === 'door' && ground && site.params.canopy) emitCanopy(plan);
	}
	course.strip([start, 1], [0, 1], cladding);
}

/** Matching windows on an extrusion share uninterrupted wall strips between their outlines. */
function isUniform([first, ...others]: readonly OpeningPlan[]): boolean {
	const keys = ['shape', 'fill', 'bottom', 'top', 'width'] as const;
	const matches = (plan: OpeningPlan) => keys.every((key) => plan[key] === first[key]);
	return others.length > 0 && others.every(matches);
}

/** Emits one undivided wall. Distant panels count bays and storeys in their UVs. */
function emitFlatWall(site: TierSite, edge: number): void {
	const { tier, open } = site;
	const { storeys, volume } = tier;
	const [x, z] = tier.normal(edge);
	const outward: Vec3 = [x, 0, z];
	const party = !open.has(edge);
	const vertex = ({ y, ring }: ProfileStation, u: 0 | 1): codes.Vertex => {
		const [px, pz] = ring[(edge + u) % ring.length];
		const position = [px, y, pz] as const;
		if (party) return { position, uv: wallUv(tier, edge, u, y) };
		const [upper, share] = locate(storeys, y);
		const above = Math.max(0, y - volume.topY) / storeyPitch(storeys);
		return { position, uv: [(u - 0.5) * site.bays(edge), upper - 1 + share + above] };
	};
	const paint = party ? codes.PAINTS.wall : distantPaint(site, edge);
	const stations = wallStations(site);
	for (const [i, upper] of stations.slice(1).entries()) {
		const [a, b] = [vertex(stations[i], 0), vertex(stations[i], 1)];
		shellQuad(site.build, [a, b, vertex(upper, 1), vertex(upper, 0)], outward, paint);
	}
}

/** Profile stations, extended at LOD 2 by the parapet that nearer levels model as members. */
function wallStations({ tier, build }: TierSite): readonly ProfileStation[] {
	const { profile, volume } = tier;
	const rise = build.lod === 2 && build.cover ? distantRise(tier, build.cover) : 0;
	const lid = { y: volume.topY + rise, ring: tier.deck };
	return profile.length === 1 || rise ? [...profile, lid] : profile;
}

function storeyPitch(storeys: readonly number[]): number {
	return (storeys[storeys.length - 1] - storeys[0]) / (storeys.length - 1);
}

/** Bay and storey size of a distant wall with its packed cell counts and wall code. */
function distantPaint(site: TierSite, edge: number): codes.Paint {
	const { storeys, volume, reference } = site.tier;
	const bays = site.bays(edge);
	const plinth = site.params.zoning === 'plinth-gate' && volume.tierIndex === 0;
	let code: number = plinth ? codes.Wall.plinth : codes.Wall.body;
	if (site.entrance === edge) code = codes.Wall.gate;
	if (!site.build.cover) code = codes.Wall.crown;
	// Clamping keeps the parity of the count, which places the central bays.
	const coded = bays > MAX_CODED_BAYS ? MAX_CODED_BAYS - (bays % 2) : bays;
	const cells = storeys.length - 1 + coded * codes.WALL_STOREYS;
	const bay = edgeWidth(reference, edge) / bays;
	return [Role.distant, bay, storeyPitch(storeys), code + cells * codes.WALL_CODES];
}
