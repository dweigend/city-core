/**
 * Owns the composable Skyways layer above City and Paths with Space-style sibling priority.
 * Sibling order defines deterministic port/envelope reservations; loads skip the geometric cache (A8).
 */

import type { CitySnapshot } from '../city/city-snapshot.ts';
import { CityNode, defineKind } from '../city-node.ts';
import type { PathPlan } from '../paths/path-plan.ts';
import type { LinkLoad, LinkReport, LinkRequest } from '../ports.ts';
import type { SkywayAudit } from './audit.ts';
import { resolveSkywayUpstream } from './skyway-dispatch.ts';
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
	type SkywayTagRule,
	sameAuthoredInputs,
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
import { checkSpanBounds } from './skyway-validate.ts';

/** Composable elevated skyway root or child layer consuming City, Paths, Terrain, and optional Space. */
export class Skyways extends CityNode implements SkywaysInputs {
	private authored: AuthoredSkywaysOptions;
	private readonly cache = new SkywayCache();
	private topoCache?: {
		readonly city: CitySnapshot;
		readonly pathPlan: PathPlan;
		readonly value: SkywayTopology;
	};

	/** Creates a detached layer. Span bounds that depend on a parent are checked once it is attached. */
	constructor(options: SkywaysOptions = {}) {
		const { name, ...authored } = readSkywaysOptions(options);
		checkSpanBounds(authored);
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
	get tagRule(): Required<SkywayTagRule> {
		return this.values.tagRule;
	}
	get minVerticalGap(): number {
		return this.values.minVerticalGap;
	}
	get maxLinks(): number {
		return this.values.maxLinks;
	}
	get galleryLevel(): number {
		return this.values.galleryLevel;
	}
	get spineLevel(): number {
		return this.values.spineLevel;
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

	/** Checks the built plan of all layers against water, buildings, terrain, streets and itself. */
	audit(): SkywayAudit {
		const { root } = this;
		return root.cache.audit(root.plan);
	}

	/** Adds child Skyways layers in priority order; only Skyways instances are accepted. */
	override add(...nodes: CityNode[]): this {
		for (const node of nodes) {
			if (!(node instanceof Skyways))
				throw new RangeError('Skyways children must be Skyways instances');
		}
		return super.add(...nodes);
	}

	/** Applies edits valid for all child layers atomically; loads-only edits keep the geometry (A8). */
	override setValues(patch: SkywaysOptions): this {
		const { name: patchedName, ...authored } = readSkywaysOptions(patch, this.authored);
		const name = this.checkedName(patchedName);
		this.checkSpans(authored, this.parent);
		if (name === this.name && sameAuthoredInputs(this.authored, authored)) return this;
		this.authored = authored;
		if (name !== this.name) super.applyValue('name', name);
		this.emitChange();
		return this;
	}

	/** Serializes authored non-default metrics, requests, loads (A3), and child layers. */
	override toJSON(): SkywaysJSON {
		return {
			...super.toJSON(),
			kind,
			...serializeSkywaysInputs(this.authored, this.parent instanceof Skyways)
		};
	}

	/** Restores a validated Skyways subtree recursively. */
	static override fromJSON(json: unknown): Skyways {
		return CityNode.restore(json, kind) as Skyways;
	}

	protected override validateParent(parent: CityNode): void {
		this.checkSpans(this.authored, parent);
	}

	/** Checks this subtree as it would resolve with these inputs under this parent. */
	private checkSpans(authored: AuthoredSkywaysOptions, parent: CityNode | null): void {
		const inherited = parent instanceof Skyways ? parent.root.values : defaults;
		checkSpanBounds(parent ? { ...inherited, ...authored } : authored);
		const metrics = parent instanceof Skyways ? inherited : { ...inherited, ...authored };
		this.traverse((node) => {
			if (node !== this && node instanceof Skyways)
				checkSpanBounds({ ...metrics, ...node.authored });
		});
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
		return resolveSkywayUpstream(this);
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
