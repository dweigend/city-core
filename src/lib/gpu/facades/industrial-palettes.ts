/** Calibrated industrial surface palettes mapped over the shared `SurfacePalette` roles. */

import { uniformArray, uniformGroup } from 'three/tsl';
import { Color, type Node } from 'three/webgpu';
import type { IndustrialParams } from '../../sim/grammars/industrial/industrial-params.ts';
import { INDUSTRIAL_TONE as Tone } from '../../sim/grammars/industrial/industrial-surfaces.ts';
import type { SurfacePalette } from './facade-surface.ts';

/** Six calibrated industrial palettes with dark infill keyed to each frame color. */
export const INDUSTRIAL_PALETTES = {
	ruhr: {
		wall: 0x9e5138,
		plinth: 0x5c3c30,
		trim: 0xcab699,
		roof: 0x857d72,
		metal: 0x2e3439,
		accent: 0xc27a30,
		pipe: 0x8a928a,
		infill: 0x2a2421,
		glass: 0x4f6773,
		frame: 0x23282c
	},
	concrete: {
		wall: 0xb7b1a4,
		plinth: 0x847e72,
		trim: 0xd9d3c6,
		roof: 0x9a9488,
		metal: 0x363c42,
		accent: 0xd6a53d,
		pipe: 0xc97b2e,
		infill: 0x353330,
		glass: 0x4b6370,
		frame: 0x282e33
	},
	bauhaus: {
		wall: 0xe6dfd0,
		plinth: 0x4d4b47,
		trim: 0xf2ede2,
		roof: 0xa6a096,
		metal: 0x23292e,
		accent: 0x35648c,
		pipe: 0xb8402e,
		infill: 0x252728,
		glass: 0x5c7988,
		frame: 0x1e2327
	},
	oxide: {
		wall: 0xbaaa8c,
		plinth: 0x6c6254,
		trim: 0xdfd5be,
		roof: 0x8c8578,
		metal: 0x763425,
		accent: 0xc49539,
		pipe: 0x4b6d60,
		infill: 0x362a23,
		glass: 0x526b70,
		frame: 0x4e251b
	},
	graphite: {
		wall: 0x4b5359,
		plinth: 0x31363a,
		trim: 0x8d9599,
		roof: 0x62686b,
		metal: 0x252b30,
		accent: 0xde9a3c,
		pipe: 0xd48334,
		infill: 0x24292c,
		glass: 0x567482,
		frame: 0x1d2226
	},
	maquette: {
		wall: 0xcfb092,
		plinth: 0x755f50,
		trim: 0xe7dac5,
		roof: 0x9d9487,
		metal: 0x455159,
		accent: 0xbf543e,
		pipe: 0x56777d,
		infill: 0x37302a,
		glass: 0x678a91,
		frame: 0x333c42
	}
} as const satisfies Readonly<Record<string, SurfacePalette>>;

const tones = Object.entries(Tone) as [keyof typeof Tone, number][];

const GLASS = tones.length;
const FRAME = GLASS + 1;

/** A single palette shared by all material passes of one facade or prototype. */
export class IndustrialPalette {
	private readonly colors = Array.from({ length: FRAME + 1 }, () => new Color());
	private readonly table = uniformArray<'color'>(this.colors, 'color').setGroup(
		uniformGroup('industrialPalette')
	);
	private current?: IndustrialParams['palette'];

	/** Reads a hull tone or one of the two glazing slots in linear working space. */
	readonly lookup = (index: number | Node<'float'> | 'glass' | 'frame'): Node<'vec3'> => {
		if (index === 'glass') return this.table.element(GLASS).rgb;
		if (index === 'frame') return this.table.element(FRAME).rgb;
		return this.table.element(index).rgb;
	};

	/** Update the padded table once per palette change, including after shader setup. */
	set(name: IndustrialParams['palette']): void {
		if (name === this.current) return;
		this.current = name;
		const palette = INDUSTRIAL_PALETTES[name];
		for (const [key, index] of tones) this.colors[index].setHex(palette[key]);
		this.colors[GLASS].setHex(palette.glass);
		this.colors[FRAME].setHex(palette.frame);
		this.table.updateType = 'none';
		if (this.table.value) this.table.updateBuffer();
		this.table.groupNode.needsUpdate = true;
	}
}
