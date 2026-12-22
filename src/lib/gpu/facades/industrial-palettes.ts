/** Calibrated industrial surface palettes and the uniform table that holds the live one. */

import { uniformArray, uniformGroup } from 'three/tsl';
import { Color, type Node } from 'three/webgpu';
import { Tone } from '../../sim/grammars/industrial/industrial-mesh.ts';
import type { IndustrialParams } from '../../sim/grammars/industrial/industrial-params.ts';

/** sRGB hex colors in `Tone` order, then glass and frame. Dark infill is keyed to each frame. */
const PALETTES: Readonly<Record<IndustrialParams['palette'], string>> = {
	// wall    plinth trim   roof   metal  accent pipe   infill glass  frame
	ruhr: '9e5138 5c3c30 cab699 857d72 454e55 c27a30 8a928a 2a2421 4f6773 343b41',
	concrete: 'b7b1a4 847e72 d9d3c6 9a9488 4b535b d6a53d c97b2e 353330 4b6370 384046',
	bauhaus: 'e6dfd0 4d4b47 f2ede2 a6a096 3c444b 35648c b8402e 252728 5c7988 2f363c',
	oxide: 'baaa8c 6c6254 dfd5be 8c8578 8a4230 c49539 4b6d60 362a23 526b70 643225',
	graphite: '4b5359 31363a 8d9599 62686b 66737c de9a3c d48334 24292c 567482 343c42',
	maquette: 'cfb092 755f50 e7dac5 9d9487 566570 bf543e 56777d 37302a 678a91 3e494f'
};
const GLASS = Object.keys(Tone).length;
const SLOTS = { glass: GLASS, frame: GLASS + 1 } as const;

export type PaletteLookup = IndustrialPalette['lookup'];

/** A single palette shared by all material passes of one facade or prototype. */
export class IndustrialPalette {
	private readonly colors = Array.from({ length: SLOTS.frame + 1 }, () => new Color());
	private readonly table = uniformArray<'color'>(this.colors, 'color').setGroup(
		uniformGroup('industrialPalette')
	);
	private current?: IndustrialParams['palette'];

	/** Reads a hull tone or one of the two glazing slots in linear working space. */
	readonly lookup = (index: number | Node<'float'> | keyof typeof SLOTS): Node<'vec3'> =>
		this.table.element(typeof index === 'string' ? SLOTS[index] : index).rgb;

	/** Update the padded table once per palette change, including after shader setup. */
	set(name: IndustrialParams['palette']): void {
		if (name === this.current) return;
		this.current = name;
		const tones = PALETTES[name].split(' ').map((hex) => Number.parseInt(hex, 16));
		for (const [i, color] of this.colors.entries()) color.setHex(tones[i]);
		this.table.updateType = 'none';
		if (this.table.value) this.table.updateBuffer();
		this.table.groupNode.needsUpdate = true;
	}
}
