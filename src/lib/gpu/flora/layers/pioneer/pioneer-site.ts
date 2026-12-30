/** Rows of one wall pioneer and its growth, shared by lichens, mosses and tufts (A5, A8). */

import { instanceIndex, smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { PIONEER_MATURATION } from '../../../../sim/flora/ecology/timeline.ts';
import type { InstanceRows } from '../instance-rows.ts';

/** Rows of one record, as in `PioneerPlan`. */
export interface PioneerNodes {
	/** Position on the wall, and radius, height or length. */
	readonly root: Node<'vec4'>;
	readonly second: Node<'vec4'>;
	readonly third: Node<'vec4'>;
	/** Moisture, light or fern flag, birth and phase. */
	readonly life: Node<'vec4'>;
	/** Size factor in [0, 1] since birth. */
	readonly maturity: Node<'float'>;
}

/** Reads the current instance once. */
export function pioneerNodes(rows: InstanceRows, growth: Node<'float'>): PioneerNodes {
	const [root, second, third, life] = [0, 1, 2, 3].map((row) =>
		rows.read(instanceIndex, row).toVar()
	);
	const maturity = smoothstep(life.z, life.z.add(PIONEER_MATURATION), growth).toVar();
	return { root, second, third, life, maturity };
}
