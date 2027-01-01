/** One facade-grammar draw per Envelope: retained opaque and glass streams plus live shading (A8). */

import * as THREE from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { EnvelopeAttributes, Scope } from '../sim/envelope/envelope-scope.ts';
import { type FacadeGrammar, type FacadeLod, grammars } from '../sim/grammars/index.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { buildWireGeometry } from './envelope-view-geometry.ts';
import { buildAxisGeometry } from './envelope-view-parts.ts';
import { BrutalistShading } from './facades/brutalist-material.ts';
import { EcoShading } from './facades/eco-material.ts';
import type { FacadeShading, FacadeShadingContext } from './facades/facade-shading.ts';
import { FacadeStream } from './facades/facade-stream.ts';
import { HistoricShading } from './facades/historic-material.ts';
import { IndustrialShading } from './facades/industrial-material.ts';
import { TubeShading } from './facades/tube-material.ts';
import { buildVolumeMesh, VolumeShading } from './facades/volume-shading.ts';

/** Guide line materials shared with the discrete Envelope draws. */
type FacadeLineMaterials = Readonly<Record<'wire' | 'axis', THREE.LineBasicNodeMaterial>>;
/** Builders of the scope guides that use these materials. */
const GUIDES = { wire: buildWireGeometry, axis: buildAxisGeometry } as const;

/** What a draw needs of a grammar to build and cache its streams. */
type FacadeBuilder = Pick<FacadeGrammar, 'build' | 'geometryKey' | 'parameters' | 'seedCadence'>;

/** A facade grammar paired with the shading that reads its mesh streams. */
export interface FacadeKind {
	/** Generates the mesh streams read by the matching shading. */
	readonly grammar: FacadeBuilder;
	/** Instanced levels of detail from near to far. Defaults to all three. */
	readonly lods?: readonly FacadeLod[];
	/** Validates and adapts authored parameters to a single opaque instanced stream. */
	readonly instancedParams?: (params: EnvelopeAttributes) => EnvelopeAttributes;
	/** Instanced caster geometry: a box per placement (default) or the coarsest level of detail. */
	readonly shadowProxy?: 'box' | 'coarsest';
	/** `instanced` shading reads per-instance attributes and shades glazing in `opaque`. */
	readonly createShading: (instanced: boolean, context?: FacadeShadingContext) => FacadeShading;
}

/** Static dispatch keyed by `Envelope.facade`; a new grammar adds one entry here. */
const FACADES: Readonly<Record<string, FacadeKind>> = Object.freeze({
	brutalist: {
		grammar: grammars.brutalist,
		instancedParams: (params) => ({ ...grammars.brutalist.extract(params) }),
		shadowProxy: 'coarsest',
		createShading: (instanced, context) => new BrutalistShading(instanced, context)
	},
	eco: {
		grammar: grammars.eco,
		instancedParams: (params) => ({ ...grammars.eco.extract(params) }),
		shadowProxy: 'coarsest',
		createShading: (instanced, context) => new EcoShading(instanced, context)
	},
	tube: {
		grammar: grammars.tube,
		instancedParams: (params) => ({ ...grammars.tube.extract(params) }),
		shadowProxy: 'coarsest',
		createShading: (instanced, context) => new TubeShading(instanced, context)
	},
	historic: {
		grammar: grammars.historic,
		createShading: (instanced, context) => new HistoricShading(instanced, context)
	},
	industrial: {
		grammar: grammars.industrial,
		instancedParams: (params) => ({ ...grammars.industrial.extract(params), glass: 'parallax' }),
		createShading: (instanced, context) => new IndustrialShading(instanced, context)
	}
});

/** Prototype without a facade: its closed volume looks the same at every distance. */
const VOLUME: FacadeKind = {
	grammar: { parameters: {}, seedCadence: 'uniform', build: buildVolumeMesh },
	lods: [0],
	shadowProxy: 'coarsest',
	createShading: (_instanced, context) => new VolumeShading(context)
};

/**
 * Draws one Envelope through its facade grammar. Layout and geometry params rebuild CPU data and
 * upload the used buffer prefix; uniform params and renderer overrides only write TSL uniforms.
 */
export class FacadeDraw {
	private readonly group = new THREE.Group();
	private readonly kind: FacadeKind;
	private readonly shading: FacadeShading;
	private readonly opaque: FacadeStream;
	private readonly glass: FacadeStream;
	private guides: { wire?: THREE.LineSegments; axis?: THREE.LineSegments } = {};
	private roots?: readonly Scope[];
	private seed?: number;
	private params?: EnvelopeAttributes;
	private geometryKey?: string;
	private disposed = false;

	/**
	 * Attaches an empty draw to the stage.
	 *
	 * @throws RangeError when `facade` names no known grammar.
	 */
	constructor(
		stage: THREE.Scene,
		readonly facade: string,
		private readonly lines: FacadeLineMaterials,
		context?: FacadeShadingContext
	) {
		this.kind = facadeKind(facade);
		this.shading = this.kind.createShading(false, context);
		this.opaque = new FacadeStream(this.shading.opaque);
		this.glass = new FacadeStream(this.shading.glass);
		this.glass.mesh.castShadow = !this.shading.glass.transparent;
		this.group.add(this.opaque.mesh, this.glass.mesh);
		stage.add(this.group);
	}

	/** Scene cadence: rebuilds geometry only when roots or a geometry-dependent input changed. */
	sync(node: Envelope): boolean {
		const { roots, seed, params } = node;
		this.shading.setSurfaces?.(node.surfaces);
		const rootsChanged = roots !== this.roots;
		if (!rootsChanged && params === this.params && seed === this.seed) return false;
		this.shading.setValues(params, seed);
		const geometryKey = facadeGeometryKey(this.kind.grammar, seed, params, 0);
		const stale = rootsChanged || geometryKey !== this.geometryKey;
		if (stale) this.rebuild(node);
		if (rootsChanged) this.clearGuides();
		this.roots = roots;
		this.seed = seed;
		this.params = params;
		this.geometryKey = geometryKey;
		return stale;
	}

	/**
	 * Frame cadence: update visibility and uniforms. Build guides only on first display.
	 *
	 * @param replaced - Hides both streams while the analytic view draws this building.
	 */
	track(style: Readonly<EnvelopeStyle>, replaced = false): void {
		this.group.visible = style.visible;
		const parts = style.parts && !replaced;
		this.opaque.mesh.visible = parts && !this.opaque.empty;
		this.glass.mesh.visible = parts && !this.glass.empty;
		this.showGuide('wire', style.wireframe);
		this.showGuide('axis', style.axes);
		this.shading.track(style.overrides);
	}

	/** Releases streams, materials and guides and detaches the draw; repeated calls are harmless. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		this.glass.dispose();
		this.shading.dispose();
		this.clearGuides();
		this.group.removeFromParent();
	}

	private rebuild(node: Envelope): void {
		const { opaque, glass } = this.kind.grammar.build(node);
		const bounds = new THREE.Box3().setFromArray(opaque.positions);
		bounds.union(new THREE.Box3().setFromArray(glass.positions));
		this.opaque.write(opaque, bounds);
		this.glass.write(glass, bounds);
	}

	private showGuide(name: keyof FacadeLineMaterials, visible: boolean): void {
		if (visible && this.roots && !this.guides[name]) {
			this.guides[name] = new THREE.LineSegments(GUIDES[name](this.roots), this.lines[name]);
			this.group.add(this.guides[name]);
		}
		const guide = this.guides[name];
		if (guide) guide.visible = visible;
	}

	private clearGuides(): void {
		for (const guide of Object.values(this.guides)) {
			guide.removeFromParent();
			guide.geometry.dispose();
		}
		this.guides = {};
	}
}

/**
 * Grammar and shading registered for an `Envelope.facade` name, or the bare volume without one.
 *
 * @throws RangeError when `facade` names no known grammar.
 */
export function facadeKind(facade: string | undefined): FacadeKind {
	if (facade === undefined) return VOLUME;
	if (Object.hasOwn(FACADES, facade)) return FACADES[facade];
	const known = Object.keys(FACADES).join(', ');
	throw new RangeError(`Unknown Envelope facade '${facade}'; expected one of: ${known}`);
}

/** Identifies the seed and params behind one LOD; streams with an equal key need no rebuild. */
export function facadeGeometryKey(
	grammar: FacadeBuilder,
	seed: number,
	params: EnvelopeAttributes,
	lod: FacadeLod
): string {
	const { parameters, seedCadence } = grammar;
	const structure = Object.keys(parameters).filter((key) => parameters[key].cadence !== 'uniform');
	const values =
		grammar.geometryKey?.(params, lod) ?? structure.map((key) => params[key]).join('/');
	return seedCadence === 'uniform' ? values : `${seed}/${values}`;
}
