/** Calibrated industrial surface palettes and the uniform table that holds the live one. */

import { uniformArray, uniformGroup } from 'three/tsl';
import { Color, type Node } from 'three/webgpu';
import type { Palette } from '../../sim/envelope/grammar-rules.ts';
import { Tone } from '../../sim/grammars/industrial/industrial-mesh.ts';
import type { IndustrialParams } from '../../sim/grammars/industrial/industrial-params.ts';

type PaletteRole = keyof typeof Tone | 'glass' | 'frame';
type ColorsOf<Roles extends readonly unknown[]> = { readonly [Slot in keyof Roles]: number };

/** Order of the colors in `PALETTES`. */
const ROLES = [
	'wall',
	'plinth',
	'trim',
	'roof',
	'metal',
	'accent',
	'pipe',
	'infill',
	'glass',
	'frame'
] as const satisfies readonly PaletteRole[];
/** One sRGB color per role. Collapses to `never` when a tone is missing from `ROLES`. */
type PaletteColors = PaletteRole extends (typeof ROLES)[number] ? ColorsOf<typeof ROLES> : never;

/** Six calibrated palettes with dark infill keyed to each frame color. */
const PALETTES: Readonly<Record<IndustrialParams['palette'], PaletteColors>> = {
	ruhr: [
		0x9e5138, 0x5c3c30, 0xcab699, 0x857d72, 0x454e55, 0xc27a30, 0x8a928a, 0x2a2421, 0x4f6773,
		0x343b41
	],
	concrete: [
		0xb7b1a4, 0x847e72, 0xd9d3c6, 0x9a9488, 0x4b535b, 0xd6a53d, 0xc97b2e, 0x353330, 0x4b6370,
		0x384046
	],
	bauhaus: [
		0xe6dfd0, 0x4d4b47, 0xf2ede2, 0xa6a096, 0x3c444b, 0x35648c, 0xb8402e, 0x252728, 0x5c7988,
		0x2f363c
	],
	oxide: [
		0xbaaa8c, 0x6c6254, 0xdfd5be, 0x8c8578, 0x8a4230, 0xc49539, 0x4b6d60, 0x362a23, 0x526b70,
		0x643225
	],
	graphite: [
		0x4b5359, 0x31363a, 0x8d9599, 0x62686b, 0x66737c, 0xde9a3c, 0xd48334, 0x24292c, 0x567482,
		0x343c42
	],
	maquette: [
		0xcfb092, 0x755f50, 0xe7dac5, 0x9d9487, 0x566570, 0xbf543e, 0x56777d, 0x37302a, 0x678a91,
		0x3e494f
	]
};
/** Table index of every role: the hull tones by code, then glass and frame. */
const TONES = Object.keys(Tone).length;
const SLOTS: Readonly<Record<PaletteRole, number>> = { ...Tone, glass: TONES, frame: TONES + 1 };

/** Keys of `Envelope.surfaces` behind the roles that have no surface of their own. */
const SURFACE_KEYS: Partial<Record<PaletteRole, string>> = {
	pipe: 'metal',
	frame: 'metal',
	infill: 'spandrel'
};

export type PaletteLookup = IndustrialPalette['lookup'];

/** A single palette shared by all material passes of one facade or prototype. */
export class IndustrialPalette {
	private readonly colors = Array.from({ length: ROLES.length }, () => new Color());
	private readonly table = uniformArray<'color'>(this.colors, 'color').setGroup(
		uniformGroup('industrialPalette')
	);
	private current?: IndustrialParams['palette'];
	private surfaces: Palette = {};

	/** Reads a hull tone or one of the two glazing slots in linear working space. */
	readonly lookup = (index: number | Node<'float'> | 'glass' | 'frame'): Node<'vec3'> =>
		this.table.element(typeof index === 'string' ? SLOTS[index] : index).rgb;

	/** Update the padded table once per palette change, including after shader setup. */
	set(name: IndustrialParams['palette']): void {
		if (name === this.current) return;
		this.current = name;
		this.write(name);
	}

	/** Lays authored finishes over the tones of their roles, in every pass and at every distance. */
	setSurfaces(surfaces: Palette): void {
		if (surfaces === this.surfaces) return;
		this.surfaces = surfaces;
		if (this.current) this.write(this.current);
	}

	private write(name: IndustrialParams['palette']): void {
		for (const [i, role] of ROLES.entries()) {
			const finish = this.surfaces[SURFACE_KEYS[role] ?? role];
			this.colors[SLOTS[role]].setHex(finish?.color ?? PALETTES[name][i]);
		}
		this.table.updateType = 'none';
		if (this.table.value) this.table.updateBuffer();
		this.table.groupNode.needsUpdate = true;
	}
}
