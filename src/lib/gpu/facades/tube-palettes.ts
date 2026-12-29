/** Linear Tube colors indexed by semantic slot. Palette changes update one shared uniform array. */

import { int, uniformArray, uniformGroup } from 'three/tsl';
import { Color, type Node } from 'three/webgpu';
import {
	TUBE_COLOR,
	TUBE_DEFAULTS,
	TUBE_PALETTES,
	type TubePalette
} from '../../sim/grammars/tube/index.ts';

// Columns follow TUBE_COLOR. Keep the six paint schemes in the grammar's menu order.
const swatches = [
	[
		0xc2bdb2, 0xf5f3e8, 0x326177, 0x0876db, 0xee3425, 0xffc913, 0x009879, 0xff721d, 0xc0cbd0,
		0x38434c
	],
	[
		0xc7bfb1, 0xeee8da, 0x343b43, 0x97251d, 0xe62b17, 0xf9582d, 0xac1a16, 0xff4626, 0xb9c0c1,
		0x383435
	],
	[
		0xc5c2b9, 0xffc314, 0x263e50, 0x537485, 0xe84a22, 0xffca05, 0xe7a619, 0xff8a0a, 0xc8d1d2,
		0x303b45
	],
	[
		0xbdb9ae, 0xf0f0e5, 0x33748c, 0x15708e, 0xff5541, 0xffcb16, 0x0d908b, 0xff8822, 0xb0bec4,
		0x233440
	],
	[
		0xbfbeb9, 0xf0f1ee, 0x36414a, 0x8596a0, 0xe2e4df, 0xb7bfc4, 0x687983, 0xcdd1d0, 0xc5ced3,
		0x303941
	],
	[
		0xc9beaa, 0xead8b8, 0x354858, 0x487483, 0xb84d30, 0xe7a72b, 0x497769, 0xe57926, 0xc3b9a7,
		0x343a3c
	]
];

/** Builds a live palette for one prototype. The owning materials release its GPU bindings. */
export class TubePaint {
	private current: TubePalette = TUBE_DEFAULTS.palette;
	private readonly colors = Object.values(TUBE_COLOR).map(
		(slot) => new Color(swatches[TUBE_PALETTES.indexOf(this.current)][slot])
	);
	private readonly table = uniformArray<'color'>(this.colors, 'color').setGroup(
		uniformGroup('tubePaint')
	);

	/** Upload the swatches only when a design changes. */
	constructor() {
		this.table.updateType = 'none';
	}

	/** Recolor every surface at scene cadence without changing the shader graph. */
	set(name: TubePalette): void {
		if (this.current === name) return;
		this.current = name;
		const row = swatches[TUBE_PALETTES.indexOf(name)];
		this.colors.forEach((value, i) => void value.setHex(row[i]));
		if (this.table.value) this.table.updateBuffer();
		this.table.groupNode.needsUpdate = true;
	}

	/** Decode the interpolated color index from matMeta.z. */
	at(slot: Node<'float'>): Node<'vec3'> {
		return this.table.element(int(slot.round())).rgb;
	}
}
