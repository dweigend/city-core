/** One facade-grammar draw per Envelope: retained opaque and glass streams plus live shading (A8). */

import {
	Box3,
	type BufferGeometry,
	Group,
	type LineBasicNodeMaterial,
	LineSegments,
	type Scene
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { EnvelopeAttributes, Scope } from '../sim/envelope/envelope-scope.ts';
import {
	type FacadeBuildOptions,
	type FacadeMesh,
	type FacadeParameterDescriptor,
	grammars
} from '../sim/grammars/index.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { buildWireGeometry } from './envelope-view-geometry.ts';
import { buildAxisGeometry } from './envelope-view-parts.ts';
import type { FacadeShading } from './facades/facade-shading.ts';
import { FacadeStream } from './facades/facade-stream.ts';
import { HistoricShading } from './facades/historic-material.ts';
import { IndustrialShading } from './facades/industrial-material.ts';

/** Guide line materials shared with the discrete Envelope draws. */
export interface FacadeLineMaterials {
	readonly wire: LineBasicNodeMaterial;
	readonly axis: LineBasicNodeMaterial;
}

/** A facade grammar paired with the shading that reads its mesh streams. */
export interface FacadeKind {
	readonly build: (envelope: Envelope, options?: FacadeBuildOptions) => FacadeMesh;
	readonly parameters: Readonly<Record<string, FacadeParameterDescriptor>>;
	/** Which buffers or uniforms depend on the seed. Defaults to geometry. */
	readonly seedCadence?: 'geometry' | 'uniform';
	/** Validates and adapts authored parameters to a single opaque instanced stream. */
	readonly instancedParams?: (params: EnvelopeAttributes) => EnvelopeAttributes;
	/** `instanced` shading reads per-instance attributes and shades glazing in `opaque`. */
	readonly createShading: (instanced: boolean) => FacadeShading;
}

/** Static dispatch keyed by `Envelope.facade`; a new grammar adds one entry here. */
const FACADES: Readonly<Record<string, FacadeKind>> = Object.freeze({
	historic: {
		build: grammars.historic.build,
		parameters: grammars.historic.parameters,
		createShading: (instanced) => new HistoricShading(instanced)
	},
	industrial: {
		build: grammars.industrial.build,
		parameters: grammars.industrial.parameters,
		seedCadence: grammars.industrial.seedCadence,
		instancedParams: (params) => ({ ...grammars.industrial.extract(params), glass: 'parallax' }),
		createShading: (instanced) => new IndustrialShading(instanced)
	}
});

/**
 * Draws one Envelope through its facade grammar. Layout and geometry params rebuild CPU data and
 * upload the used buffer prefix; uniform params and renderer overrides only write TSL uniforms.
 */
export class FacadeDraw {
	readonly facade: string;
	private readonly group = new Group();
	private readonly kind: FacadeKind;
	private readonly shading: FacadeShading;
	private readonly opaque: FacadeStream;
	private readonly glass: FacadeStream;
	private wire?: LineSegments;
	private axes?: LineSegments;
	private roots?: readonly Scope[];
	private seed?: number;
	private params?: EnvelopeAttributes;
	private disposed = false;

	/**
	 * Attaches an empty draw to the stage.
	 *
	 * @throws RangeError when `facade` names no known grammar.
	 */
	constructor(
		stage: Scene,
		facade: string,
		private readonly lines: FacadeLineMaterials
	) {
		this.facade = facade;
		this.kind = facadeKind(facade);
		this.shading = this.kind.createShading(false);
		this.opaque = new FacadeStream(this.shading.opaque);
		this.glass = new FacadeStream(this.shading.glass);
		this.glass.mesh.castShadow = !this.shading.glass.transparent;
		this.group.add(this.opaque.mesh, this.glass.mesh);
		stage.add(this.group);
	}

	/** Scene cadence: rebuilds geometry only when roots or a geometry-dependent input changed. */
	sync(node: Envelope): boolean {
		const { roots, seed, params } = node;
		const rootsChanged = roots !== this.roots;
		if (!rootsChanged && params === this.params && seed === this.seed) return false;
		this.shading.setValues(params, seed);
		if (!needsFacadeRebuild(this.kind, rootsChanged, seed, this.seed, params, this.params)) {
			this.params = params;
			this.seed = seed;
			return false;
		}
		const mesh = this.kind.build(node);
		const bounds = new Box3().setFromArray(mesh.opaque.positions);
		bounds.union(new Box3().setFromArray(mesh.glass.positions));
		this.opaque.write(mesh.opaque, bounds);
		this.glass.write(mesh.glass, bounds);
		if (rootsChanged) this.clearGuides();
		this.roots = roots;
		this.seed = seed;
		this.params = params;
		return true;
	}

	/** Frame cadence: update visibility and uniforms. Build guides only on first display. */
	track(style: Readonly<EnvelopeStyle>): void {
		this.group.visible = style.visible;
		this.opaque.mesh.visible = style.parts && !this.opaque.empty;
		this.glass.mesh.visible = style.parts && !this.glass.empty;
		if (this.roots && style.wireframe && !this.wire) {
			this.wire = this.addLines(buildWireGeometry(this.roots), this.lines.wire);
		}
		if (this.roots && style.axes && !this.axes) {
			this.axes = this.addLines(buildAxisGeometry(this.roots), this.lines.axis);
		}
		if (this.wire) this.wire.visible = style.wireframe;
		if (this.axes) this.axes.visible = style.axes;
		this.shading.track(style.overrides);
	}

	/** Releases streams, materials and guides once and detaches the draw. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		this.glass.dispose();
		this.shading.dispose();
		this.clearGuides();
		this.group.removeFromParent();
	}

	private clearGuides(): void {
		releaseLines(this.wire);
		releaseLines(this.axes);
		this.wire = undefined;
		this.axes = undefined;
	}

	private addLines(geometry: BufferGeometry, material: LineBasicNodeMaterial): LineSegments {
		const lines = new LineSegments(geometry, material);
		this.group.add(lines);
		return lines;
	}
}

/**
 * Grammar and shading registered for an `Envelope.facade` name.
 *
 * @throws RangeError when `facade` names no known grammar.
 */
export function facadeKind(facade: string): FacadeKind {
	if (Object.hasOwn(FACADES, facade)) return FACADES[facade];
	const known = Object.keys(FACADES).join(', ');
	throw new RangeError(`Unknown Envelope facade '${facade}'; expected one of: ${known}`);
}

/** True when roots or a geometry-dependent input changed. */
export function needsFacadeRebuild(
	kind: FacadeKind,
	rootsChanged: boolean,
	seed: number,
	lastSeed: number | undefined,
	params: EnvelopeAttributes,
	lastParams: EnvelopeAttributes | undefined
): boolean {
	if (rootsChanged || (kind.seedCadence !== 'uniform' && seed !== lastSeed)) return true;
	const { parameters } = kind;
	return Object.keys(parameters).some(
		(key) => parameters[key].cadence !== 'uniform' && params[key] !== lastParams?.[key]
	);
}

function releaseLines(lines?: LineSegments): void {
	lines?.removeFromParent();
	lines?.geometry.dispose();
}
