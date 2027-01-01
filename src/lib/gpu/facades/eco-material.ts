/** Eco materials for separate Envelope streams and merged EnvelopeSet prototypes (A8). */

import * as tsl from 'three/tsl';
import { BackSide, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { EnvelopeAttributes } from '../../sim/envelope/envelope-scope.ts';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { grammars, MaterialRole as Role } from '../../sim/grammars/index.ts';
import * as pattern from './eco-material-patterns.ts';
import type { FacadeShading, FacadeShadingContext } from './facade-shading.ts';
import * as shading from './facade-shading.ts';
import { RoleFinishes } from './role-finishes.ts';

const { createChannelMaterial, INSTANCE_TONE, isCode, isRole, meta, write } = shading;
const { color, float, Fn, If, mix, property, smoothstep, uniform, uv, vec3 } = tsl;
type Float = Node<'float'>;
type Vec3 = Node<'vec3'>;
type Channels = ReturnType<typeof createChannelMaterial>['channels'] & { opacity: Float };
type Surface = {
	finish: Float;
	tone: Float;
	glow: Float;
	finishes: RoleFinishes;
	pixel: ReturnType<typeof pattern.pixelSize>;
};

const facing = tsl.normalView.dot(tsl.positionViewDirection).abs().saturate();
// Between membrane (0.87) and algae (0.88), so rounding of interpolated values cannot flip a face.
const algae = meta.z.greaterThanEqual(0.875);
const bubble = isRole(Role.accent).and(algae);
const solar = meta.z.greaterThanEqual(0.85);
const sail = solar.and(isRole(Role.trim).or(isRole(Role.door)));
const moduleCell = solar.and(isRole(Role.spandrel));

/** Owns the Eco programs and their live finish, tone and room light uniforms. */
export class EcoShading implements FacadeShading {
	/** Solid relief including glazing for merged instances. */
	readonly opaque: MeshStandardNodeMaterial;
	/** Standalone translucent pass or the shared instance program. */
	readonly glass: MeshStandardNodeMaterial;
	private readonly finish = uniform(0);
	private readonly tone = uniform(0.5);
	private readonly glow = uniform(0.12);
	private readonly finishes = new RoleFinishes();
	private disposed = false;

	/** Builds the shader graphs once per Envelope or prototype. */
	constructor(instanced: boolean, context?: FacadeShadingContext) {
		this.opaque = this.material(instanced ? 'merged' : 'solid', context);
		this.glass = instanced ? this.opaque : this.material('glass', context);
	}

	/** Validates the authored coordinates before writing any uniforms. */
	setValues(params: EnvelopeAttributes): void {
		const { finish, tone, glow } = grammars.eco.extract(params);
		this.finish.value = grammars.eco.parameters.finish.options.indexOf(finish);
		this.tone.value = tone;
		this.glow.value = glow;
	}

	/** Replaces every face of a role, including planted beds, solar cells and algae. */
	setSurfaces(surfaces: Palette): void {
		this.finishes.set(surfaces);
	}

	/** Eco reads authored values and placement tones directly. */
	track(): void {}

	/** Releases each distinct material once, including on repeated teardown. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.opaque.dispose();
		if (this.glass !== this.opaque) this.glass.dispose();
	}

	private material(pass: 'solid' | 'merged' | 'glass', context?: FacadeShadingContext) {
		const { material, channels } = createChannelMaterial();
		const output = { ...channels, opacity: property('float') };
		const placement =
			pass === 'merged' ? tsl.attribute<'float'>(INSTANCE_TONE, 'float') : float(-1);
		const tone = placement.lessThan(0).select(this.tone, placement);
		material.name = `eco-${pass}`;
		material.shadowSide = BackSide;
		material.receivedShadowPositionNode = context?.shadowReceiver.positionNode() ?? null;
		material.transparent = pass === 'glass';
		if (material.transparent) material.opacityNode = output.opacity;
		material.colorNode = Fn(({ material }) => {
			if ('isShadowPassMaterial' in material && material.isShadowPassMaterial) return vec3(0);
			const { finish, glow, finishes } = this;
			const surface = { tone, finish, glow, finishes, pixel: pattern.pixelSize() };
			write(output, { emission: vec3(0), metalness: 0, roughness: 0.9, opacity: 1 });
			if (pass === 'merged') {
				If(isRole(Role.glass).or(bubble), () => glazing(output, surface)).Else(() =>
					solid(output, surface)
				);
			} else if (pass === 'glass') glazing(output, surface);
			else solid(output, surface);
			If(finishes.isStyled(), () => write(output, { ...finishes.surface(uv()) }));
			return output.color.mul(meta.w.mul(0.55).add(0.45));
		})();
		return material;
	}
}

function solid(output: Channels, surface: Surface): void {
	const { finish, tone, glow, finishes, pixel } = surface;
	If(isCode(finish, 0), () => write(output, { color: modelClay(tone) })).Else(() =>
		natural(output, surface)
	);
	If(isRole(Role.distant), () => {
		const edge = uv().fract().sub(0.5).abs();
		const half = meta.z.div(0.35).oneMinus().saturate().sqrt().mul(0.5);
		const width = pixel.width.x.add(pixel.width.y).mul(0.35).max(0.001);
		const pane = smoothstep(half.sub(width), half.add(width), edge.x.max(edge.y)).oneMinus();
		const seed = uv().x.floor().add(uv().y.floor().mul(137)).add(10000);
		const wall = finishes.tint(Role.wall, output.color);
		output.color.assign(mix(wall, finishes.tint(Role.glass, color(0x263840).rgb), pane));
		output.emission.assign(color(0xffbb69).mul(pane).mul(lit(seed, glow)));
	});
}

function modelClay(tone: Float): Vec3 {
	const shades: [Role, number][] = [
		[Role.trim, 1.13],
		[Role.timber, 0.81],
		[Role.accent, 0.56],
		[Role.plinth, 0.65],
		[Role.roof, 0.9],
		[Role.metal, 0.43],
		[Role.door, 0.72],
		[Role.spandrel, 0.32]
	];
	const shade = shades.reduce<Float>(
		(base, [role, value]) => isRole(role).select(float(value), base),
		float(1)
	);
	return mix(color(0xd7d5ce), color(0xeedbc0), tone).mul(shade);
}

function natural(output: Channels, surface: Surface): void {
	const { pixel } = surface;
	const metal = isRole(Role.metal).or(pattern.meshPanel);
	const gloss = moduleCell.or(sail).select(float(0.22), float(0.73));
	output.roughness.assign(metal.select(float(0.36), gloss));
	output.metalness.assign(metal.select(float(0.62), float(0)));
	If(pattern.meshPanel, () => write(output, pattern.perforation(pixel)))
		.ElseIf(moduleCell, () => write(output, { color: pattern.photovoltaic(facing, pixel) }))
		.ElseIf(sail, () => write(output, { color: mix(color(0xfffaeb), color(0xb9d7d4), facing) }))
		.Else(() => write(output, { color: paint(surface).mul(meta.y.mul(0.12).add(0.94)) }));
}

function paint({ finish, tone, pixel }: Surface): Vec3 {
	const base = property('vec3');
	const timber = isRole(Role.timber);
	const plinth = isRole(Role.plinth);
	const wall = isRole(Role.wall).or(plinth).or(isRole(Role.distant));
	const pocket = pattern.phase(0.65, 0.82).and(isRole(Role.accent).or(isRole(Role.roof)));
	const baked = pattern.phase(0.4, 0.6).and(timber.not());
	const shade = plinth.and(baked.not()).select(float(0.65), float(1));
	const lush = isCode(finish, 4);
	const metal = lush.select(color(0x36726d), color(0x535e65));
	const roof = lush.select(color(0x466344), color(0x706156));
	const accent = meta.y.lessThan(0.5).select(color(0xaf5533), color(0x608049));
	If(pocket, () => void base.assign(pattern.soil()))
		.ElseIf(
			baked.or(wall.and(isCode(finish, 3))),
			() => void base.assign(pattern.fired(tone).mul(shade))
		)
		.ElseIf(wall, () => void base.assign(pattern.masonry(finish, tone).mul(shade)))
		.ElseIf(
			timber.and(pattern.phase(0.42, 0.58)),
			() => void base.assign(pattern.basketry(tone, pixel))
		)
		.ElseIf(timber.or(isRole(Role.door)), () => {
			const wood = pattern.lumber(tone, pixel.width.x);
			base.assign(timber.select(wood, wood.mul(0.72)));
		})
		.ElseIf(isRole(Role.trim), () => void base.assign(color(0xe6d7b8)))
		.ElseIf(isRole(Role.metal), () => void base.assign(metal))
		.ElseIf(isRole(Role.roof), () => void base.assign(roof))
		.ElseIf(isRole(Role.accent), () => void base.assign(accent))
		.Else(() => void base.assign(color(0x354854)));
	return base;
}

function lit(seed: Float, glow: Float): Float {
	return smoothstep(0.66, 0.87, tsl.hash(seed)).mul(glow.mul(3));
}

function glazing(output: Channels, { finish, tone, glow, pixel }: Surface): void {
	const clay = isCode(finish, 0);
	const membrane = pattern.phase(0.78, 0.87);
	const rooms = color(0xffbc68).mul(lit(meta.y.mul(65535), glow));
	const green = vec3(0).toVar();
	If(algae.and(clay.not()), () => void green.assign(pattern.culture(facing)));
	output.roughness.assign(clay.select(float(0.46), bubble.select(float(0.34), float(0.16))));
	If(bubble, () => write(output, pattern.bubbleSurface(pixel, green, glow, clay)))
		.ElseIf(clay, () => {
			const model = mix(color(0x343b40), color(0x514b44), tone);
			const paint = algae.select(vec3(0.22), membrane.select(vec3(0.69), model));
			write(output, { color: paint, emission: rooms.mul(0.12) });
		})
		.ElseIf(algae, () => write(output, { color: green, emission: green.mul(glow) }))
		.ElseIf(membrane, () => write(output, { color: mix(color(0xf8ffef), color(0x9eced0), facing) }))
		.Else(() => {
			const pane = isCode(finish, 4).select(color(0x245760), color(0x20323e));
			write(output, { color: pane, emission: rooms });
		});
}
