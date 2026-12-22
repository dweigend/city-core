/** Load-bearing relief of a tier: corner piers, bay mullions or a diagrid, and the floor belts. */

import { dot } from '../../grid/planar-geometry.ts';
import { paintOf, type ToneName } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { HARD_CORNER, type Points, type WallEdge } from './industrial-sections.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { edgeWidth, neighbors, type Range, range } from './industrial-topology.ts';

/** Widths of corner piers and of mullions or diagrid legs, reference relief and belt height. */
interface StructureSpec extends Readonly<Record<'pier' | 'mullion' | 'depth' | 'belt', number>> {
	readonly tone: ToneName;
}

/** Sizes per structural system in meters, shared with the distant wall pattern. */
export const STRUCTURE_SPECS: Readonly<Record<IndustrialParams['structure'], StructureSpec>> =
	Object.freeze({
		flush: { pier: 0.18, mullion: 0, depth: 0.09, belt: 0.12, tone: 'trim' },
		pilasters: { pier: 0.55, mullion: 0.24, depth: 0.31, belt: 0.23, tone: 'trim' },
		'steel-grid': { pier: 0.37, mullion: 0.11, depth: 0.22, belt: 0.19, tone: 'metal' },
		'deep-concrete': { pier: 0.69, mullion: 0.31, depth: 0.4, belt: 0.31, tone: 'trim' },
		diagrid: { pier: 0.36, mullion: 0.13, depth: 0.2, belt: 0.2, tone: 'metal' }
	});

/** Anchorage of all ribs behind the wall face, closing the shadow gap. */
const RIB_BACK = -0.04;
/** Shares of the relief depth. Belts pass in front of every pier face, even on faceted walls. */
const RELIEF = { pier: 0.8, rib: 0.6, belt: 1.15 } as const;
/** Smallest pier, its share at a soft corner, and its largest share of the adjoining walls. */
const PIER = { min: 0.05, soft: 0.63, maxShare: 0.34 } as const;
/** Belt anchorage, rise above the deck at the eaves and setback before an oblique party corner. */
const BELT = { back: -0.08, lip: 0.02, margin: 0.32, minWall: 0.18 } as const;
const MIN_MULLION_BAY = 0.7;
/** Narrowest diagrid cell and wall in meters, and flattest rise of a leg per meter of run. */
const DIAGRID = { minCell: 1.2, minWall: 0.8, minSlope: 0.6 } as const;

/** Bakes relief structure into the base fabric, below the exterior attachment lanes. */
export function emitStructure(site: TierSite): void {
	const { tier, members, params, open } = site;
	if (members.lod === 2) return;
	const spec = STRUCTURE_SPECS[params.structure];
	const levels = ribElevations(site);
	// The diagrid is the primary structure of its design, so every detail level keeps it.
	const diagrid = params.structure === 'diagrid';
	const filled = diagrid ? members.lod === 0 : members.shows('subdivision');
	for (const edge of tier.edgeRoles.keys()) {
		emitPier(site, edge, levels, spec);
		const walls = filled && open.has(edge) ? levels.map((y) => site.wall(edge, y)) : [];
		if (diagrid) emitDiagrid(site, walls, spec);
		else emitMullions(site, walls, spec);
		if (open.has(edge)) emitBelts(site, edge, spec);
	}
}

/** Rib stations. Tapered piers need every fold and floor, where their width changes or ends. */
function ribElevations({ tier, members }: TierSite): number[] {
	const { profile, storeys, volume } = tier;
	if (profile.length === 1 && members.lod === 1) return [volume.bottomY, volume.topY];
	const levels = [...tier.levels, ...storeys].sort((a, b) => a - b);
	return levels.filter((y, i) => i === 0 || y - levels[i - 1] > 1e-5);
}

/** Belts on every storey line and under the deck, swept through folds parallel to the wall. */
function emitBelts(site: TierSite, edge: number, { depth, belt, tone }: StructureSpec): void {
	const { storeys, volume } = site.tier;
	const front = depth * RELIEF.belt;
	for (const line of storeys.slice(1, volume.openTop ? -1 : undefined)) {
		if (site.wall(edge, line).width < BELT.minWall) continue;
		const eaves = line === volume.topY;
		const bottom = line - (eaves ? belt : belt / 2);
		const top = line + (eaves ? BELT.lip : belt / 2);
		const rings = [bottom, ...site.tier.folds(bottom, top), top].map((y) => {
			const wall = site.wall(edge, y);
			return wall.band([BELT.back, front], site.joints(wall, site.open, BELT.margin, front));
		});
		site.members.sweep(rings, paintOf(tone, 'matte'));
	}
}

/** One continuous pier swept up a shared corner mitre, split only where an edge vanishes. */
function emitPier(site: TierSite, vertex: number, levels: readonly number[], spec: StructureSpec) {
	const { tier } = site;
	const [previous] = neighbors(tier.reference, vertex);
	const [before, after] = [previous, vertex].map((edge) => site.open.has(edge));
	if (!before && !after) return;
	const hard = dot(tier.normal(previous), tier.normal(vertex)) <= HARD_CORNER;
	const front = spec.depth * RELIEF.pier;
	const sections = levels.flatMap((y) => {
		const wall = site.wall(vertex, y);
		const adjoining = Math.min(edgeWidth(wall.ring, vertex), edgeWidth(wall.ring, previous));
		const width = Math.min(spec.pier * (hard ? 1 : PIER.soft), adjoining * PIER.maxShare);
		if (width < PIER.min) return [];
		if (!before) return [halfPier(site, wall, 0, [width, front])];
		if (!after) return [halfPier(site, site.wall(previous, y), 1, [width, front])];
		return [wall.corner(width, [RIB_BACK, front])];
	});
	// The kite section of a free hard corner has no side facing the wall.
	site.members.sweep(sections, paintOf(spec.tone, 'matte'), !(hard && before && after));
}

/** Half pier on a party line, without anchorage where an acute corner would cross the line. */
function halfPier(site: TierSite, wall: WallEdge, end: 0 | 1, [width, front]: Range): Points {
	const inner = Math.abs(end - width / 2 / wall.width);
	const [from, to] = end ? [inner, 1] : [0, inner];
	const back = site.members.fits([wall.point(end, RIB_BACK)]) ? RIB_BACK : 0;
	const [start, stop] = [wall.point(from, back), wall.point(to, back)];
	return [start, stop, wall.point(to, front), wall.point(from, front)];
}

/** Mullions on the bay axes, up to the storey line where a tapered wall crowds them. */
function emitMullions(site: TierSite, walls: readonly WallEdge[], spec: StructureSpec): void {
	const bays = walls.length && spec.mullion ? site.bays(walls[0].edge) : 0;
	const roomy = walls.filter(({ width }) => width / bays >= MIN_MULLION_BAY);
	for (const i of range(bays).slice(1)) {
		const depth = [RIB_BACK, spec.depth * RELIEF.rib] as const;
		const sections = roomy.map((wall) => wall.rib(i / bays, spec.mullion, depth));
		site.members.sweep(sections, paintOf(spec.tone, 'matte'), true);
	}
}

/** Two mirrored legs per cell and storey. Alternate storeys invert, so that legs share nodes. */
function emitDiagrid(site: TierSite, walls: readonly WallEdge[], spec: StructureSpec): void {
	const { storeys } = site.tier;
	for (const [i, top] of walls.length ? storeys.slice(1).entries() : []) {
		const bottom = storeys[i];
		const rise = top - bottom;
		const widths = [bottom, top].map((y) => site.wall(walls[0].edge, y).width);
		const cells = site.bays(walls[0].edge, Math.min(...widths), DIAGRID.minCell);
		const run = Math.max(...widths) / cells / 2;
		if (Math.min(...widths) < DIAGRID.minWall || rise < run * DIAGRID.minSlope) continue;
		const stations = walls.filter(({ y }) => y >= bottom && y <= top);
		for (const leg of range(2 * cells)) {
			const nodes = [Math.floor(leg / 2) + (leg % 2), Math.floor(leg / 2) + 0.5];
			const [from, to] = (i % 2 ? nodes.reverse() : nodes).map((node) => node / cells);
			const span = Math.abs(to - from);
			const sections = stations.map((wall) => {
				const across = spec.mullion * Math.hypot(1, (span * wall.width) / rise);
				const t = (wall.y - bottom) / rise;
				// Each end shifts toward the other, so that legs meet side by side.
				const shift = Math.min(span * 0.45, across / 2 / wall.width) * (1 - 2 * t);
				const u = from + (to - from) * t + Math.sign(to - from) * shift;
				return wall.rib(u, across, [RIB_BACK, spec.depth * RELIEF.rib]);
			});
			site.members.sweep(sections, paintOf(spec.tone, 'matte'), true);
		}
	}
}
