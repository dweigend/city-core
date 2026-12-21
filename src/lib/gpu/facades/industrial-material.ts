/** Industrial facade shading for the baked hull, members and opaque or clear glazing streams. */

import {
	attribute,
	color,
	Fn,
	float,
	fract,
	fwidth,
	hash,
	If,
	mix,
	property,
	smoothstep,
	uniform,
	uniformArray,
	uv,
	vec2,
	vec3
} from 'three/tsl';
import { Color, FrontSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import { CLADDING_KINDS, grammars, MaterialRole as Role } from '../../sim/grammars/index.ts';
import {
	INDUSTRIAL_FINISH as Finish,
	INDUSTRIAL_PANE as Pane,
	INDUSTRIAL_TONE as Tone
} from '../../sim/grammars/industrial/industrial-surfaces.ts';
import { hashSeed } from '../../sim/seeded-random.ts';
import { type FacadeShading, INSTANCE_TONE } from './facade-shading.ts';
import {
	claddingFactor,
	groundShade,
	hashSalt,
	type SurfacePalette,
	seam
} from './facade-surface.ts';
import { clearGlass, frameMask, parallaxGlass, slattedDoor } from './industrial-glass.ts';
import { INDUSTRIAL_PALETTES } from './industrial-palettes.ts';

type Scalar = Node<'float'>;
type Albedo = Node<'vec3'>;
type PaletteLookup = (index: number | Scalar) => Albedo;

/** Role followed by tone/finish, pane size/shape or distant bay/storey counts. */
const meta = attribute<'vec4'>('matMeta', 'vec4');
const GLASS = Object.keys(Tone).length;
const FRAME = GLASS + 1;
const WARM_LAMP = color(0xf0c98a).rgb;

/** Owns the industrial materials and the live cladding, palette and seed uniforms (A8). */
export class IndustrialShading implements FacadeShading {
	readonly opaque: MeshStandardNodeMaterial;
	readonly glass: MeshStandardNodeMaterial;
	private readonly colors = Array.from({ length: FRAME + 1 }, () => new Color());
	private readonly palette = uniformArray<'color'>(this.colors, 'color');
	private readonly claddingIndex = uniform(0);
	private readonly detailSeed = uniform(0);
	private disposed = false;

	/** Creates the material pair; instanced draws use the opaque material for every pane. */
	constructor(instanced: boolean) {
		this.update({}, 0);
		const palette: PaletteLookup = (index) => this.palette.element(index).rgb;
		const tone = instanced ? attribute<'float'>(INSTANCE_TONE, 'float') : float(-1);
		this.opaque = opaqueMaterial(palette, this.claddingIndex, this.detailSeed, tone);
		this.glass = instanced ? this.opaque : clearGlass(meta, palette(GLASS), palette(FRAME));
	}

	/** Validates the authored appearance and writes uniforms without touching geometry. */
	setValues(params: EnvelopeAttributes, seed = 0): void {
		this.update(params, seed);
	}

	/** Industrial shading has no frame-cadence style overrides. */
	track(): void {}

	/** Releases each material once, including when both streams share it. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		if (this.glass !== this.opaque) this.glass.dispose();
	}

	private update(params: EnvelopeAttributes, seed: number): void {
		const appearance = grammars.industrial.extract(params);
		const palette: SurfacePalette = INDUSTRIAL_PALETTES[appearance.palette];
		for (const [key, index] of Object.entries(Tone)) {
			this.colors[index].setHex(palette[key as keyof typeof Tone]);
		}
		this.colors[GLASS].setHex(palette.glass);
		this.colors[FRAME].setHex(palette.frame);
		this.claddingIndex.value = CLADDING_KINDS.indexOf(appearance.cladding);
		this.detailSeed.value = hashSeed(seed, 'industrial', 'surface') & 0xff;
	}
}

function isCode(value: Scalar, code: number): Node<'bool'> {
	return value.sub(code).abs().lessThan(0.5);
}

function opaqueMaterial(palette: PaletteLookup, cladding: Scalar, seed: Scalar, tone: Scalar) {
	const material = new MeshStandardNodeMaterial({ side: FrontSide });
	const emission = property('vec3');
	const roughness = property('float');
	const metalness = property('float');
	material.colorNode = Fn(() => {
		const detail = seed.add(tone.max(0).mul(255).floor()).toVar();
		const brightness = mix(1, mix(0.86, 1.14, tone), tone.greaterThanEqual(0).toFloat());
		const prepared = prepareSurface(cladding, detail, palette);
		const albedo = property('vec3');
		emission.assign(vec3(0));
		roughness.assign(0.86);
		metalness.assign(0);
		If(isCode(meta.x, Role.glass), () => {
			const pane = parallaxGlass(meta, detail, palette(GLASS), palette(FRAME), prepared.frame);
			albedo.assign(pane.color);
			emission.assign(pane.emission);
			roughness.assign(pane.roughness);
			metalness.assign(pane.metalness);
		})
			.ElseIf(isCode(meta.x, Role.door).and(isCode(meta.w, Pane.door)), () => {
				albedo.assign(prepared.door);
				roughness.assign(0.58);
				metalness.assign(0.44);
			})
			.ElseIf(isCode(meta.x, Role.distant), () => {
				albedo.assign(distantWall(prepared, palette, detail));
			})
			.Else(() => {
				albedo.assign(hull(prepared, palette, roughness, metalness));
			});
		return albedo.mul(brightness);
	})();
	material.emissiveNode = emission;
	material.roughnessNode = roughness;
	material.metalnessNode = metalness;
	return material;
}

function prepareSurface(cladding: Scalar, seed: Scalar, palette: PaletteLookup) {
	const surfaceUv = uv();
	const cells = surfaceUv.mul(meta.yz);
	const cellPixel = fwidth(cells).toVar();
	// Distant quads have normalized UVs. Estimate cladding scale from the authored cell counts.
	const distant = isCode(meta.x, Role.distant).toFloat();
	const metric = mix(surfaceUv, cells.mul(vec2(3.2, 3.8)), distant);
	const door = slattedDoor(meta, palette(Tone.metal), palette(FRAME)).toVar();
	const frame = frameMask(meta).toVar();
	return {
		cells,
		cellPixel,
		door,
		frame,
		cladding: claddingFactor(metric.x, metric.y, cladding, seed).toVar(),
		roof: seam(surfaceUv.x, fwidth(surfaceUv.x), 0.8, 0.04).mul(-0.1).add(1).toVar(),
		louver: seam(surfaceUv.y, fwidth(surfaceUv.y), 1 / 14, 0.018)
			.mul(-0.55)
			.add(0.78)
			.toVar()
	};
}

function hull(
	surface: ReturnType<typeof prepareSurface>,
	palette: PaletteLookup,
	roughness: Scalar,
	metalness: Scalar
): Albedo {
	const base = palette(meta.y.add(0.5)).toVar();
	const shade = float(1).toVar();
	If(isCode(meta.z, Finish.cladding), () => {
		shade.assign(surface.cladding.mul(groundShade()));
	})
		.ElseIf(isCode(meta.z, Finish.roof), () => {
			shade.assign(surface.roof);
			roughness.assign(0.68);
		})
		.ElseIf(isCode(meta.z, Finish.interior), () => {
			shade.assign(0.42);
		})
		.ElseIf(isCode(meta.z, Finish.steel), () => {
			roughness.assign(0.45);
			metalness.assign(0.5);
		})
		.ElseIf(isCode(meta.z, Finish.pipe), () => {
			roughness.assign(0.42);
			metalness.assign(0.35);
		})
		.ElseIf(isCode(meta.z, Finish.louver), () => {
			shade.assign(surface.louver);
			metalness.assign(0.28);
		});
	return base.mul(shade);
}

function distantWall(
	{ cells, cellPixel, cladding }: ReturnType<typeof prepareSurface>,
	palette: PaletteLookup,
	seed: Scalar
): Albedo {
	const cell = fract(cells);
	const center = cell.x.sub(0.5).abs();
	const edge = center.sub(0.32).max(float(0.24).sub(cell.y)).max(cell.y.sub(0.83));
	const rate = cellPixel.x.max(cellPixel.y).clamp(0.008, 0.2);
	const window = smoothstep(rate.negate(), rate, edge).oneMinus();
	const frame = smoothstep(rate.negate(), rate, edge.add(0.036)).oneMinus();
	const mullion = smoothstep(0.014, rate.add(0.03), center).oneMinus();
	const room = hash(cells.floor().dot(vec2(47, 131)).add(hashSalt(seed)));
	const glass = mix(palette(GLASS).mul(0.85), WARM_LAMP, room.mul(0.35).add(0.02));
	const pane = mix(palette(FRAME), glass, frame.mul(mullion.oneMinus()));
	const wall = palette(Tone.wall).mul(cladding).mul(groundShade());
	return mix(wall, pane, window);
}
