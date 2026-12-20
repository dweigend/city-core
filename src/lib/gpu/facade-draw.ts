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

/** Guide line materials shared with the discrete Envelope draws. */
export interface FacadeLineMaterials {
	readonly wire: LineBasicNodeMaterial;
	readonly axis: LineBasicNodeMaterial;
}

/** A facade grammar paired with the shading that reads its mesh streams. */
interface FacadeKind {
	readonly build: (envelope: Envelope, options?: FacadeBuildOptions) => FacadeMesh;
	readonly parameters: Readonly<Record<string, FacadeParameterDescriptor>>;
	readonly createShading: () => FacadeShading;
}

/** Static dispatch keyed by `Envelope.facade`; a new grammar adds one entry here. */
const FACADES: Readonly<Record<string, FacadeKind>> = Object.freeze({
	historic: {
		build: grammars.historic.build,
		parameters: grammars.historic.parameters,
		createShading: () => new HistoricShading()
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
		if (!Object.hasOwn(FACADES, facade)) {
			const known = Object.keys(FACADES).join(', ');
			throw new RangeError(`Unknown Envelope facade '${facade}'; expected one of: ${known}`);
		}
		this.facade = facade;
		this.kind = FACADES[facade];
		this.shading = this.kind.createShading();
		this.opaque = new FacadeStream(this.shading.opaque);
		this.glass = new FacadeStream(this.shading.glass);
		this.group.add(this.opaque.mesh, this.glass.mesh);
		stage.add(this.group);
	}

	/** Scene cadence: rebuilds geometry only when roots, seed or a structural param changed. */
	sync(node: Envelope): void {
		this.shading.setValues(node.params);
		const rootsChanged = node.roots !== this.roots;
		const structural = rootsChanged || node.seed !== this.seed || this.paramsChanged(node.params);
		this.params = node.params;
		if (!structural) return;
		this.roots = node.roots;
		this.seed = node.seed;
		if (rootsChanged) this.replaceGuides(node.roots);
		const mesh = this.kind.build(node);
		const bounds = new Box3().setFromArray(mesh.opaque.positions);
		bounds.union(new Box3().setFromArray(mesh.glass.positions));
		this.opaque.write(mesh.opaque, bounds);
		this.glass.write(mesh.glass, bounds);
	}

	/** Frame cadence: draw switches and live uniforms, never vertex data. */
	track(style: Readonly<EnvelopeStyle>): void {
		this.group.visible = style.visible;
		this.opaque.mesh.visible = this.glass.mesh.visible = style.parts;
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
		releaseLines(this.wire);
		releaseLines(this.axes);
		this.group.removeFromParent();
	}

	private paramsChanged(params: EnvelopeAttributes): boolean {
		const { parameters } = this.kind;
		return Object.keys(parameters).some(
			(key) => parameters[key].cadence !== 'uniform' && params[key] !== this.params?.[key]
		);
	}

	private replaceGuides(roots: readonly Scope[]): void {
		releaseLines(this.wire);
		releaseLines(this.axes);
		this.wire = this.addLines(buildWireGeometry(roots), this.lines.wire);
		this.axes = this.addLines(buildAxisGeometry(roots), this.lines.axis);
	}

	private addLines(geometry: BufferGeometry, material: LineBasicNodeMaterial): LineSegments {
		const lines = new LineSegments(geometry, material);
		this.group.add(lines);
		return lines;
	}
}

function releaseLines(lines?: LineSegments): void {
	lines?.removeFromParent();
	lines?.geometry.dispose();
}
