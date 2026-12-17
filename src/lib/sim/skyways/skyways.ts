/**
 * Owns the composable Skyways layer above City and Paths with Space-style sibling priority.
 * Sibling order defines deterministic port/envelope reservations; loads skip the geometric cache (A8).
 */

import { City } from '../city/city.ts';
import type { CitySnapshot } from '../city/city-snapshot.ts';
import { CityNode, defineKind } from '../city-node.ts';
import { findSceneChild } from '../city-scene.ts';
import type { PathPlan } from '../paths/path-plan.ts';
import { Paths, planning } from '../paths/paths.ts';
import type { LinkLoad, LinkReport, LinkRequest } from '../ports.ts';
import { Space } from '../space/space.ts';
import { findSceneTerrain } from '../terrain/terrain.ts';
import {
	type AuthoredSkywaysOptions,
	defaults,
	readSkywaysOptions,
	resolveSkywaysInputs,
	type SkywayMetrics,
	type SkywayPattern,
	type SkywaysInputs,
	type SkywaysJSON,
	type SkywaysOptions,
	sameGeometryInputs,
	sameLoads,
	serializeSkywaysInputs
} from './skyway-options.ts';
import {
	emptySkywayPlan,
	SkywayCache,
	type SkywayLayerSpec,
	type SkywayPlan,
	type SkywayUpstream
} from './skyway-plan.ts';
import { buildSkywayTopology, emptyTopology, type SkywayTopology } from './skyway-topology.ts';

/** Composable elevated skyway root or child layer consuming City, Paths, Terrain, and optional Space. */
export class Skyways extends CityNode implements SkywaysInputs {
	private authored: AuthoredSkywaysOptions;
	private readonly cache = new SkywayCache();
	private topoCache?: {
		readonly city: CitySnapshot;
		readonly pathPlan: PathPlan;
		readonly value: SkywayTopology;
	};

	/** Creates a detached Skyways root or child layer with validated metric inputs. */
	constructor(options: SkywaysOptions = {}) {
		const { name, ...authored } = readSkywaysOptions(options);
		resolveSkywaysInputs(authored);
		super({ name }, kind);
		this.authored = authored;
	}

	get pattern(): SkywayPattern {
		return this.values.pattern;
	}
	get maxGrade(): number {
		return this.values.maxGrade;
	}
	get headroom(): number {
		return this.values.headroom;
	}
	get maxOutdoorRise(): number {
		return this.values.maxOutdoorRise;
	}
	get width(): number {
		return this.values.width;
	}
	get thickness(): number {
		return this.values.thickness;
	}
	get minSpan(): number {
		return this.values.minSpan;
	}
	get maxSpan(): number {
		return this.values.maxSpan;
	}
	get clashGap(): number {
		return this.values.clashGap;
	}
	get requests(): readonly LinkRequest[] {
		return this.values.requests;
	}
	get loads(): readonly LinkLoad[] {
		return this.values.loads;
	}

	/** Coordinate-free unit and ground walking topology for external simulations. */
	get topology(): SkywayTopology {
		const root = this.root;
		const upstream = root.resolveUpstream();
		if (!upstream) return emptyTopology();
		if (root.topoCache?.city === upstream.city && root.topoCache.pathPlan === upstream.pathPlan)
			return root.topoCache.value;
		const value = buildSkywayTopology(upstream.city.units, upstream.city.ports, upstream.pathPlan);
		root.topoCache = { city: upstream.city, pathPlan: upstream.pathPlan, value };
		return value;
	}

	/** Complete frozen plan across this root and all ordered child Skyways layers. */
	get plan(): SkywayPlan {
		const root = this.root;
		const upstream = root.resolveUpstream();
		if (!upstream) return emptySkywayPlan();
		return root.cache.read(upstream, root.layerSpecs(), root.collectLoads());
	}

	/** Reports for this layer (or combined reports across all layers on the root). */
	get reports(): readonly LinkReport[] {
		const full = this.plan;
		if (this === this.root) return full.reports;
		const key = layerKeyOf(this, this.root);
		return full.layers.find((layer) => layer.key === key)?.reports ?? Object.freeze([]);
	}

	/** Adds child Skyways layers in priority order; only Skyways instances are accepted. */
	override add(...nodes: CityNode[]): this {
		for (const node of nodes) {
			if (!(node instanceof Skyways))
				throw new RangeError('Skyways children must be Skyways instances');
		}
		const result = super.add(...nodes);
		this.root.cache.invalidateGeometry();
		return result;
	}

	/** Detaches child Skyways layers and invalidates the affected plan. */
	override remove(...nodes: CityNode[]): this {
		const before = this.children.length;
		const result = super.remove(...nodes);
		if (this.children.length !== before) this.root.cache.invalidateGeometry();
		return result;
	}

	/** Applies validated edits atomically; loads-only edits skip the geometric cache (A8). */
	override setValues(patch: SkywaysOptions): this {
		const { name = this.name, ...authored } = readSkywaysOptions(patch, this.authored);
		const prev = this.values;
		const next = resolveSkywaysInputs(authored, this.inheritedMetrics());
		if (name && name !== this.name && this.parent?.children.some((child) => child.name === name))
			throw new RangeError('name must be unique among siblings');
		const geoSame = name === this.name && sameGeometryInputs(prev, next);
		const loadsSame = sameLoads(prev.loads, next.loads);
		if (geoSame && loadsSame) return this;
		this.authored = authored;
		if (name !== this.name) super.applyValue('name', name);
		if (!geoSame) this.root.cache.invalidateGeometry();
		if (!loadsSame) this.root.cache.updateLoads(this.root.collectLoads());
		this.emitChange();
		return this;
	}

	/** Serializes authored non-default metrics, requests, loads (A3), and child layers. */
	override toJSON(): SkywaysJSON {
		return {
			...super.toJSON(),
			kind,
			...serializeSkywaysInputs(this.authored, this.inheritedMetrics())
		};
	}

	/** Restores a validated Skyways subtree recursively. */
	static override fromJSON(json: unknown): Skyways {
		return CityNode.restore(json, kind) as Skyways;
	}

	private get root(): Skyways {
		let current: Skyways = this;
		while (current.parent instanceof Skyways) current = current.parent;
		return current;
	}

	private get values(): SkywaysInputs {
		return resolveSkywaysInputs(this.authored, this.inheritedMetrics());
	}

	private inheritedMetrics(): SkywayMetrics {
		return this.parent instanceof Skyways ? this.root.values : defaults;
	}

	private activeNodes(): readonly Skyways[] {
		const kids = this.children.filter((child): child is Skyways => child instanceof Skyways);
		return kids.length ? kids : [this];
	}

	private layerSpecs(): readonly SkywayLayerSpec[] {
		return this.activeNodes().map((node, i) => ({
			owner: node,
			key: layerKeyOf(node, this, i),
			inputs: node.values
		}));
	}

	private collectLoads(): ReadonlyMap<string, LinkLoad> {
		const map = new Map<string, LinkLoad>();
		for (const node of this.activeNodes()) {
			for (const load of node.values.loads) map.set(load.key, load);
		}
		return map;
	}

	private resolveUpstream(): SkywayUpstream | undefined {
		const siblings = this.parent?.children;
		const city = siblings?.find((n) => n instanceof City) ?? findSceneChild(this, City);
		const paths = siblings?.find((n) => n instanceof Paths) ?? findSceneChild(this, Paths);
		if (!city || !paths) return undefined;
		const terrain = findSceneTerrain(this);
		const space = siblings?.find((n) => n instanceof Space) ?? findSceneChild(this, Space);
		return {
			city: city.snapshot,
			pathPlan: paths.plan,
			surface: terrain?.currentSurface() ?? paths[planning].base.routes.source.surface,
			halfWorld: terrain ? terrain.size * 0.5 : Infinity,
			space,
			spaceComplex: space?.complex
		};
	}
}

function layerKeyOf(node: Skyways, root: Skyways, index?: number): string {
	return node === root
		? node.name || 'root'
		: node.name || `layer-${index ?? root.children.indexOf(node)}`;
}

const kind = 'Skyways';
defineKind(
	kind,
	(name, { kind, variation, children, ...fields }) => new Skyways({ ...fields, name })
);
