/** Maintains the unedited city and replaces only blocks affected by an authored local edit. */

import type { Design, PathPlan, Planning } from '../paths/path-plan.ts';
import { type PathTraffic, residentialTraffic } from '../paths/path-traffic.ts';
import type { StreetWidth } from '../paths/street-widths.ts';
import type { Port } from '../ports.ts';
import type { Space } from '../space/space.ts';
import type { SpaceComplex } from '../space/space-complex.ts';
import { freezeSet } from '../value-validation.ts';
import { buildMassing, type Massing } from './block-massing.ts';
import { blockAt, type CityBlock, civicSquares, vacant } from './blocks.ts';
import type { BlockOverrides, CityMassingInputs } from './city-options.ts';
import type { CityUnit } from './massing.ts';

/** Changes relative to the preceding snapshot of this City. */
export interface CityChanges {
	/** True when all geometry needs rebuilding. */
	readonly full: boolean;
	/** Block and street indices affected by the last edit. */
	readonly cells: ReadonlySet<number>;
	readonly edges: ReadonlySet<number>;
}

/** Fitted blocks and residential demand on the original rights of way. */
export interface CitySnapshot extends PathTraffic {
	/** Consecutive within one City. Skipped revisions require a full refresh. */
	readonly revision: number;
	/** Stable key for renderer-side variation. */
	readonly seed: number;
	/** Reservations before residential trips. */
	readonly plan: PathPlan;
	/** Widths in meters, indexed by street. */
	readonly widths: readonly StreetWidth[];
	/** Per-cell uses, in Grid order. */
	readonly blocks: readonly CityBlock[];
	/** True when City.massing is set, even if no block fits a building. */
	readonly massingActive: boolean;
	/** Derived CPU building units when City.massing is active; empty otherwise. */
	readonly units: readonly CityUnit[];
	/** Derived dry docking ports for all CPU building units; empty when massing is off. */
	readonly ports: readonly Port[];
	/** Automatic civic square indices on the original plan. */
	readonly squares: ReadonlySet<number>;
	/** Unbuildable paved remnants before local edits, in Grid order. */
	readonly remnants: readonly number[];
	/** Local edits since the previous revision. */
	readonly changes: CityChanges;
}

interface Original {
	readonly base: Design;
	readonly complex?: SpaceComplex;
	readonly blocks: readonly CityBlock[];
	readonly squares: ReadonlySet<number>;
	readonly remnants: readonly number[];
	readonly traffic: PathTraffic;
}

/** Owns the initial unedited survey and one most recent set of overrides. */
export class CityCache {
	private original?: Original;
	private last?: CitySnapshot;
	private overrides?: BlockOverrides;
	private massing?: CityMassingInputs;
	private buildings?: Massing;

	/** Keeps resident journeys and all unaffected blocks stable as a scope moves or clears. */
	read(
		{ base, plan }: Planning,
		overrides: BlockOverrides,
		massing: CityMassingInputs | undefined,
		seed: number,
		space?: Space
	): CitySnapshot {
		const complex = plan.groups.length ? space?.complex : undefined;
		const full =
			this.original?.base !== base ||
			this.original.complex !== complex ||
			seed !== this.last?.seed ||
			this.massing !== massing;
		const previous = full ? undefined : this.last;
		if (previous?.plan === plan && this.overrides === overrides) return previous;
		const original = full || !this.original ? survey(base, complex, space) : this.original;
		const changes = changedCells(base, plan, overrides, previous, this.overrides);
		const blocks = fitEdits(original, plan, overrides, changes, previous, space);
		const rules = massing && {
			...massing,
			seed,
			floorHeight: space?.floorHeight ?? massing.floorHeight
		};
		const { surface } = base.routes.source;
		const reusable = previous && this.buildings;
		this.buildings = buildMassing(blocks, plan.lands, rules, surface, reusable);
		this.original = original;
		this.overrides = overrides;
		this.massing = massing;
		this.last = Object.freeze({
			...original.traffic,
			plan,
			widths: plan.widths,
			seed,
			changes,
			revision: (this.last?.revision ?? 0) + 1,
			blocks,
			massingActive: massing !== undefined,
			units: this.buildings.units,
			ports: this.buildings.ports,
			squares: original.squares,
			remnants: original.remnants
		});
		return this.last;
	}
}

function survey(base: Design, complex?: SpaceComplex, space?: Space): Original {
	const blocks = base.plan.groups.map((_, cell) => blockAt(base, base.plan, cell, space));
	const squares = civicSquares(base.plan, blocks);
	const remnants = Object.freeze(
		blocks.flatMap(({ role, cell }) => (role === 'paved' ? [cell] : []))
	);
	const traffic = residentialTraffic(
		base,
		blocks.map((block) => block.role === 'built')
	);
	return { base, complex, blocks: Object.freeze(blocks), squares, remnants, traffic };
}

/** Undo returns the original frozen survey. Dormant edits leave the current array intact. */
function fitEdits(
	original: Original,
	plan: PathPlan,
	overrides: BlockOverrides,
	changes: CityChanges,
	previous?: CitySnapshot,
	space?: Space
): readonly CityBlock[] {
	const { base, squares } = original;
	if (plan === base.plan && !Object.keys(overrides).length) return original.blocks;
	const current = previous?.blocks ?? original.blocks;
	if (!changes.cells.size) return current;
	const blocks = current.slice();
	for (const cell of changes.cells) {
		const recut = plan.cells.has(cell) && !squares.has(cell);
		const block = recut ? blockAt(base, plan, cell, space) : original.blocks[cell];
		const role = Object.hasOwn(overrides, block.key) ? overrides[block.key] : undefined;
		blocks[cell] = role ? vacant(block, role) : block;
	}
	return Object.freeze(blocks);
}

function changedCells(
	base: Design,
	plan: PathPlan,
	next: BlockOverrides,
	previous?: CitySnapshot,
	prior?: BlockOverrides
): CityChanges {
	const edges = new Set<number>();
	const cells = new Set<number>();
	const before = previous?.plan ?? base.plan;
	const candidates = before === plan ? [] : new Set([...before.changed, ...plan.changed]);
	for (const index of candidates) {
		const first = before.widths[index];
		const last = plan.widths[index];
		if (first.left === last.left && first.right === last.right) continue;
		const { cell, other } = plan.network.edges[index];
		edges.add(index);
		cells.add(cell);
		if (other >= 0) cells.add(other);
	}
	const earlier = previous ? prior : undefined;
	for (const key of new Set([...Object.keys(earlier ?? {}), ...Object.keys(next)])) {
		const index = base.routes.source.indices.get(key);
		if (index !== undefined && ownRole(earlier, key) !== ownRole(next, key)) cells.add(index);
	}
	return Object.freeze({ full: !previous, cells: freezeSet(cells), edges: freezeSet(edges) });
}

function ownRole(overrides: BlockOverrides | undefined, key: string) {
	return overrides && Object.hasOwn(overrides, key) ? overrides[key] : undefined;
}
