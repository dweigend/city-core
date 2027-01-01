/**
 * Plans the plants of buildings or free ground in stages: surfaces, water, succession, plants, hardware.
 * Every stage is kept until its own inputs change, so an edit replans only what depends on it.
 */

import { hashSeed } from '../seeded-random.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import type { FloraSurfaces } from './contracts/surfaces.ts';
import { planSuccession, type SuccessionPlan } from './ecology/succession.ts';
import type { FloraStructure } from './flora-options.ts';
import { type FloraStats, floraStats } from './flora-stats.ts';
import { planBlossoms } from './growers/blossom/blossom-plan.ts';
import type { BlossomPlan } from './growers/blossom/blossom-types.ts';
import { planClimbing } from './growers/climbing/climb-plan.ts';
import type { ClimbPlan } from './growers/climbing/climb-types.ts';
import { planDeck } from './growers/deck/deck-plan.ts';
import type { DeckPlan } from './growers/deck/deck-types.ts';
import { planHanging } from './growers/hanging/hanging-plan.ts';
import type { HangingPlan } from './growers/hanging/hanging-types.ts';
import { planHardware } from './growers/hardware/hardware-plan.ts';
import type { HardwarePlan } from './growers/hardware/hardware-types.ts';
import { planPioneers } from './growers/pioneer/pioneer-plan.ts';
import type { PioneerPlan } from './growers/pioneer/pioneer-types.ts';
import { MIN_AMOUNT } from './growers/planting-density.ts';
import { planTrees } from './growers/tree/tree-plan.ts';
import type { TreePlan } from './growers/tree/tree-types.ts';
import { planHydrology } from './hydrology/hydrology-plan.ts';
import type { HydrologyPlan } from './hydrology/hydrology-types.ts';
import { isolateLayer } from './isolate-layer.ts';
import { remember } from './remember.ts';
import { collectSurfaces } from './surfaces/collect-surfaces.ts';
import { readFacade } from './surfaces/facade-reading.ts';
import { collectGround, hasGround, reliefReader } from './surfaces/ground-surface.ts';
import { type PlacedBuilding, poseKeys } from './surfaces/placed-buildings.ts';

/** What surrounds a Flora node. Both parts are optional for a node with its own ground. */
export interface FloraSite {
	readonly buildings: readonly PlacedBuilding[];
	/** Ground and water below an authored area; flat and dry without it. */
	readonly terrain?: TerrainSurface;
}

/** Independent layers of a plan. Unchanged layers keep their identity across edits. */
export interface FloraLayers {
	/** Walls, ledges, decks, ground, tree slots and water paths. */
	readonly surfaces: FloraSurfaces;
	readonly hydrology: HydrologyPlan;
	readonly succession: SuccessionPlan;
	readonly hanging: HangingPlan;
	readonly climbing: ClimbPlan;
	readonly deck: DeckPlan;
	readonly tree: TreePlan;
	readonly pioneers: PioneerPlan;
	readonly blossoms: BlossomPlan;
	readonly hardware: HardwarePlan;
}

/** Counters that tell the renderer which buffers to upload again. */
export interface FloraRevisions {
	/** Rises with every layer except pioneers and blossoms. */
	readonly base: number;
	readonly pioneers: number;
	readonly blossoms: number;
}

/** Complete greening of one Flora node. */
export interface FloraPlan extends FloraLayers {
	readonly stats: FloraStats;
	/** Equal keys mean equal plans, also after saving and loading. */
	readonly structuralKey: string;
	readonly revisions: FloraRevisions;
}

/** Plans one Flora node and keeps the latest result of every stage. */
export class FloraPlanner {
	private latest?: FloraPlan;
	private readonly surfaces = remember(collectSurfaces, (buildings, seed) => [
		seed,
		...buildings.flatMap((item) => [
			item.name,
			item.planted,
			item.planted ? readFacade(item) : item.envelope.volume,
			...poseKeys(item)
		])
	]);
	private readonly relief = remember(reliefReader(), (area, terrain) => [
		...[area.groundX, area.groundZ, area.groundWidth, area.groundDepth, terrain]
	]);
	private readonly ground = remember(collectGround, (area, relief, buildings, seed) => [
		...[area.groundX, area.groundZ, area.groundWidth, area.groundDepth, relief, seed],
		...buildings.flatMap((item) => [item.name, item.envelope.volume, ...poseKeys(item)])
	]);
	private readonly signature = remember(surfaceSignature);
	private readonly hydrology = remember(
		(surfaces: FloraSurfaces, rainfall: number, irrigation: number, windDir: number) =>
			planHydrology(surfaces, { rainfall, irrigation, windDir })
	);
	private readonly succession = remember(planSuccession);
	private readonly hanging = remember(planHanging);
	private readonly climbing = remember(planClimbing);
	private readonly deck = remember(
		({ decks, grounds }: FloraSurfaces, amount: number, seed: number) =>
			planDeck([...decks, ...grounds], amount, seed)
	);
	private readonly tree = remember(planTrees);
	private readonly pioneers = remember(planPioneers);
	private readonly blossoms = remember(
		(
			climbing: ClimbPlan,
			hanging: HangingPlan,
			deck: DeckPlan,
			tree: TreePlan,
			amount: number,
			seed: number
		) => planBlossoms({ climbing, hanging, deck, tree }, amount, seed)
	);
	private readonly hardware = remember(planHardware, (surfaces, hydrology, needs, seed) => [
		...[surfaces, hydrology, seed],
		...[needs.isEquipped, needs.hasClimbers, needs.hasDecks, needs.hasTrees]
	]);
	private readonly published = {
		surfaces: remember(isolateLayer<FloraSurfaces>),
		hydrology: remember(isolateLayer<HydrologyPlan>),
		succession: remember(isolateLayer<SuccessionPlan>),
		hanging: remember(isolateLayer<HangingPlan>),
		climbing: remember(isolateLayer<ClimbPlan>),
		deck: remember(isolateLayer<DeckPlan>),
		tree: remember(isolateLayer<TreePlan>),
		pioneers: remember(isolateLayer<PioneerPlan>),
		blossoms: remember(isolateLayer<BlossomPlan>),
		hardware: remember(isolateLayer<HardwarePlan>)
	};

	/** Returns the plan for the current inputs. The same inputs return the same object. */
	read(site: FloraSite, inputs: FloraStructure, seed: number): FloraPlan {
		const internal = this.planLayers(site, inputs, seed);
		const layers = this.publishLayers(internal);
		const { latest } = this;
		const changed = changedLayers(layers, latest);
		if (latest && changed.length === 0) return latest;
		const { base, pioneers, blossoms } = latest?.revisions ?? { base: 0, pioneers: 0, blossoms: 0 };
		const isBase = changed.some((name) => name !== 'pioneers' && name !== 'blossoms');
		this.latest = Object.freeze({
			...layers,
			stats: floraStats(internal),
			structuralKey: structuralKey(this.signature(internal.surfaces), inputs, seed),
			revisions: Object.freeze({
				base: base + (isBase ? 1 : 0),
				pioneers: pioneers + (changed.includes('pioneers') ? 1 : 0),
				blossoms: blossoms + (changed.includes('blossoms') ? 1 : 0)
			})
		});
		return this.latest;
	}

	private publishLayers(internal: FloraLayers): FloraLayers {
		return {
			surfaces: this.published.surfaces(internal.surfaces),
			hydrology: this.published.hydrology(internal.hydrology),
			succession: this.published.succession(internal.succession),
			hanging: this.published.hanging(internal.hanging),
			climbing: this.published.climbing(internal.climbing),
			deck: this.published.deck(internal.deck),
			tree: this.published.tree(internal.tree),
			pioneers: this.published.pioneers(internal.pioneers),
			blossoms: this.published.blossoms(internal.blossoms),
			hardware: this.published.hardware(internal.hardware)
		};
	}

	private planLayers(
		{ buildings, terrain }: FloraSite,
		inputs: FloraStructure,
		seed: number
	): FloraLayers {
		const surfaces = hasGround(inputs)
			? this.ground(inputs, this.relief(inputs, terrain), buildings, seed)
			: this.surfaces(buildings, seed);
		const { walls, ledges, treeSlots } = surfaces;
		const { rainfall, irrigation, windDir } = inputs;
		const hydrology = this.hydrology(surfaces, rainfall, irrigation, windDir);
		const succession = this.succession(surfaces, hydrology, seed);
		const hanging = this.hanging(ledges, inputs.hanging, seed);
		const climbing = this.climbing(walls, succession.cohorts, inputs.climbing, seed);
		const deck = this.deck(surfaces, inputs.decks, seed);
		const tree = this.tree(treeSlots, inputs.trees, seed);
		const needs = {
			isEquipped: inputs.ecoHardware,
			hasClimbers: inputs.climbing > MIN_AMOUNT,
			hasDecks: inputs.decks > MIN_AMOUNT,
			hasTrees: inputs.trees > MIN_AMOUNT
		};
		return {
			...{ surfaces, hydrology, succession, hanging, climbing, deck, tree },
			pioneers: this.pioneers(walls, hydrology, succession.cohorts, inputs.pioneers, seed),
			blossoms: this.blossoms(climbing, hanging, deck, tree, inputs.blossoms, seed),
			hardware: this.hardware(surfaces, hydrology, needs, seed)
		};
	}
}

function changedLayers(layers: FloraLayers, latest?: FloraLayers): (keyof FloraLayers)[] {
	const names = Object.keys(layers) as (keyof FloraLayers)[];
	return names.filter((name) => layers[name] !== latest?.[name]);
}

/** All layers follow from the surfaces, the structural inputs and the seed. */
function structuralKey(surfaces: string, inputs: FloraStructure, seed: number): string {
	const { rainfall, irrigation, windDir, pioneers, blossoms } = inputs;
	const { hanging, climbing, decks, trees, ecoHardware } = inputs;
	const values = [rainfall, irrigation, windDir, pioneers, blossoms, hanging, climbing, decks];
	const key = [surfaces, ...values, trees, ecoHardware].join('/');
	return hashSeed(seed, 'flora-plan', key).toString(16).padStart(8, '0');
}

function surfaceSignature(surfaces: FloraSurfaces): string {
	const { walls, ledges, decks, grounds, treeSlots, occluders } = surfaces;
	// Ground joins only where it exists, so the keys of greened buildings stay the same.
	const content = JSON.stringify([walls, ledges, decks, treeSlots, occluders, ...grounds]);
	return hashSeed(0, 'flora-surfaces', content).toString(16);
}
