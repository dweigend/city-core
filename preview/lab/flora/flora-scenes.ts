/** Three groups of buildings for the Flora lab, their camera presets and the start state from the URL. */

import {
	Envelope,
	type Flora,
	type FloraStyleName,
	grammars,
	type Palette,
	type RingInput,
	type Vec3
} from '#lib';

export { capture } from '../tube/tube-capture.ts';

export const sceneNames = ['courtyard-block', 'eco-terrace', 'street-row'] as const;
export const styleNames: readonly FloraStyleName[] = ['gouache', 'moebius', 'riso', 'solarpunk'];
export const cameraNames = [
	'Hero 3/4',
	'Pioneers & Sill',
	'Algae & Cistern',
	'Wisteria & Berries',
	'Roof Terrace'
] as const;
export type SceneName = (typeof sceneNames)[number];
export type CameraName = (typeof cameraNames)[number];

/** Camera position and orbit target in world meters for a vertical field of view of 30 degrees. */
export interface CameraPose {
	readonly position: Vec3;
	readonly target: Vec3;
}

type Plan = Flora['plan'];
type Strip = Plan['surfaces']['slots'][number]['rest'][number];
type EdgeRoles = RingInput['edgeRoles'];

const { recipes, eco, historic } = grammars;

/** Warm limestone and timber finishes of the rule-based buildings. */
export const palette: Palette = {
	...recipes.pick('limestone-classic').palette,
	wall: { color: 0xf0e1c6, roughness: 0.94 },
	trim: { color: 0xf3e9d3, roughness: 0.9 },
	frame: { color: 0x4d5a52, roughness: 0.74 },
	glass: { color: 0x3f6470, roughness: 0.24, metalness: 0.08 },
	base: { color: 0xbd9c79, roughness: 0.94 },
	Roof: { color: 0xcdbd9c, roughness: 0.95 },
	entry: { color: 0x5d4636, roughness: 0.82 },
	timber: { color: 0xc99d6b, roughness: 0.86 },
	screen: { color: 0xc79a69, roughness: 0.84, pattern: 'perforated', patternScale: 0.18 },
	screenFrame: { color: 0x6b5644, roughness: 0.8 }
};

const builders: Readonly<Record<SceneName, (seed: number) => Envelope[]>> = {
	'courtyard-block': courtyardBlock,
	'eco-terrace': ecoTerrace,
	'street-row': streetRow
};
const heroes: Readonly<Record<SceneName, CameraPose>> = {
	'courtyard-block': { position: [25, 9.5, 36], target: [0.6, 5.6, 1.5] },
	'eco-terrace': { position: [15, 9.5, 44], target: [0, 6.4, 2] },
	'street-row': { position: [22, 8.5, 39], target: [0.4, 5.4, 1.5] }
};

/** Builds the detached buildings of one scene. The seed picks the free recipe slots. */
export function createBuildings(name: SceneName, seed: number): Envelope[] {
	return builders[name](seed);
}

/**
 * Reads the start state from the URL. Menu entries also match in lowercase with hyphens, such as
 * `camera=roof-terrace`. Missing or unreadable values use the defaults, numbers are clamped.
 */
export function readStart(search: string) {
	const query = new URLSearchParams(search);
	function choice<T extends string>(key: string, names: readonly T[]): T {
		const wanted = query.get(key) ?? '';
		return names.find((name) => name === wanted || slug(name) === wanted) ?? names[0];
	}
	function number(key: string, fallback: number, max: number): number {
		const value = Number.parseFloat(query.get(key) ?? '');
		return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback;
	}
	return {
		scene: choice('scene', sceneNames),
		style: choice('style', styleNames),
		camera: choice('camera', cameraNames),
		dayOfYear: number('day', 142, 365),
		years: number('years', 22, 30),
		abstraction: number('abstraction', 0.14, 1),
		seed: Math.round(number('seed', 7, 999))
	};
}

/** Pose of a camera preset. Close views follow the plan; a missing subject shows the hero view. */
export function cameraPose(camera: CameraName, scene: SceneName, { surfaces }: Plan): CameraPose {
	const { slots, decks } = surfaces;
	const strips = slots.flatMap(({ rest }) => rest);
	const habitat = sunniest(strips.toSorted((a, b) => a.wall.origin[1] - b.wall.origin[1]));
	const algae = sunniest(slots.flatMap(({ algae }) => algae ?? []));
	const trellis = sunniest(slots.flatMap(({ trellises }) => trellises));
	const roof = decks.toSorted((a, b) => b.origin[1] - a.origin[1])[0];
	const poses: Record<CameraName, CameraPose | undefined> = {
		'Hero 3/4': heroes[scene],
		'Pioneers & Sill': habitat && inFront(habitat, [2.2, 2, 5.2], [0.3, 1.7, 0]),
		'Algae & Cistern': algae && inFront(algae, [4.4, 1.9, 4.4], [-0.5, 1.5, 0.5]),
		'Wisteria & Berries': trellis && inFront(trellis, [3.4, 2.6, 10.5], [0.3, 2.9, 0]),
		'Roof Terrace': roof && aboveRoof(roof)
	};
	return poses[camera] ?? heroes[scene];
}

/** First strip on a wall that faces the sun and the hero camera, or any other one. */
function sunniest(strips: readonly Strip[]): Strip | undefined {
	return strips.find(({ wall }) => wall.w[2] > 0.5) ?? strips[0];
}

function slug(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** Shots are in meters to the right of a wall strip, above its foot and in front of its steps. */
function inFront({ wall, u }: Strip, eye: Vec3, look: Vec3): CameraPose {
	const { origin, u: along, w, footing } = wall;
	const at = ([right, up, away]: Vec3): Vec3 => [
		origin[0] + along[0] * (u + right) + w[0] * (away + footing),
		origin[1] + up,
		origin[2] + along[2] * (u + right) + w[2] * (away + footing)
	];
	return { position: at(eye), target: at(look) };
}

function aboveRoof({ origin, u, v, width, depth }: Plan['surfaces']['decks'][number]): CameraPose {
	const [x, y, z] = origin.map((start, i) => start + (u[i] * width + v[i] * depth) / 2);
	return { position: [x + 9.5, y + 5.2, z + 13.5], target: [x + 0.4, y + 0.9, z] };
}

/** Limestone block with two setbacks and a low wing around a sunny court. */
function courtyardBlock(seed: number): Envelope[] {
	const roles = ['side', 'court', 'court', 'side'] as const;
	const tiers = [
		tier([-10, -8, 8, 4], 0, 7.2, roles),
		tier([-10, -8, 1, 4], 7.2, 10.8, roles),
		tier([-10, -8, -2, -1], 10.8, 14.4, roles)
	];
	const wing = tier([-10, 4, -3, 11], 0, 4.2, ['side', 'street', 'court', 'party']);
	const limestone = (offset: number) =>
		recipes.resolve('limestone-classic', { seed: seed + offset, palette });
	return [
		new Envelope({
			name: 'main',
			floorHeight: 3.6,
			roofs: true,
			volume: { tiers },
			...limestone(0)
		}),
		new Envelope({ name: 'wing', floorHeight: 3.6, roofs: true, volume: wing, ...limestone(13) })
	];
}

/** Earthen planter terraces in two tiers. */
function ecoTerrace(): Envelope[] {
	const roles = ['side', 'street', 'side', 'court'] as const;
	const tiers = [tier([-9, -6, 9, 6], 0, 6.8, roles), tier([-9, -6, 2, 1], 6.8, 13.6, roles)];
	const design = { ...eco.presets['wave-terrace'], finish: 'earth', greenery: 0.35 } as const;
	return [
		new Envelope({
			name: 'terrace',
			floorHeight: 3.4,
			roofs: true,
			volume: { tiers },
			...eco.resolve(design)
		})
	];
}

/** Two recipe houses that share party walls with a historic one between them. */
function streetRow(seed: number): Envelope[] {
	const west = tier([-14.5, -5, -5.5, 5], 0, 10.4, ['side', 'street', 'party', 'court']);
	const center = tier([-5.5, -5, 5.5, 5], 0, 12.6, ['party', 'street', 'party', 'court']);
	const east = tier([5.5, -5, 14.5, 5], 0, 9.8, ['party', 'street', 'side', 'court']);
	const limestone = recipes.resolve('limestone-classic', { seed, palette });
	const timber = recipes.resolve('timber-screen', { seed: seed + 29, palette });
	const gruenderzeit = historic.resolve('berliner-gruenderzeit');
	return [
		new Envelope({ name: 'west', floorHeight: 3.4, roofs: true, volume: west, ...limestone }),
		new Envelope({
			name: 'center',
			floorHeight: 3.6,
			roofs: true,
			volume: center,
			...gruenderzeit
		}),
		new Envelope({ name: 'east', floorHeight: 3.2, roofs: true, volume: east, ...timber })
	];
}

/** Box tier over `[west, north, east, south]` in meters. Roles run west, south, east, north. */
function tier(
	[x0, z0, x1, z1]: readonly [number, number, number, number],
	bottomY: number,
	topY: number,
	edgeRoles: EdgeRoles
): RingInput {
	const ring: RingInput['ring'] = [
		[x0, z0],
		[x0, z1],
		[x1, z1],
		[x1, z0]
	];
	return { ring, bottomY, topY, edgeRoles };
}
