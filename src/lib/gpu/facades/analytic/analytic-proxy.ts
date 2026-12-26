/** Shadow casters of the analytic view, rebuilt at scene cadence (A8) and never drawn. */

import { BoxGeometry, type BufferGeometry, Vector3 } from 'three/webgpu';
import type { Envelope } from '../../../sim/envelope/envelope.ts';
import type {
	AnalyticField,
	AnalyticSpec
} from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import { ANALYTIC_VECTORS } from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import { grammars } from '../../../sim/grammars/index.ts';
import { writeFacade } from '../facade-stream.ts';

/** Shape of the LOD 2 shadow proxy: the plain shell without parts outside of the hull. */
const SHELL = { system: 'monolith', cores: 0, cut: 0 } as const;
/** Segments across and up a turned wall, which keep it within the shadow lift of the relief. */
const TURNED = { across: 8, up: 24 } as const;

/** Fills `target` with the closed shell that casts the shadow of the active building. */
export function writeShadowProxy(
	target: BufferGeometry,
	field: AnalyticField,
	node: Envelope,
	spec: AnalyticSpec
): void {
	if (field === 'twist') {
		target.dispose();
		target.copy(turnedShell(spec));
		return;
	}
	const { opaque, glass } = grammars.brutalist.build(node, { lod: 2, params: SHELL });
	writeFacade(target, opaque, glass);
}

/** Straight box of the shrunken footprint whose sections turn like the twist relief. */
function turnedShell({ payload, center, size }: AnalyticSpec): BufferGeometry {
	// Chart half widths of the east-west and the north-south walls; see `packSpec()`.
	const [length, width] = [payload[8] * 2, payload[32] * 2];
	const rate = payload[(ANALYTIC_VECTORS - 1) * 4];
	const { across, up } = TURNED;
	const shell = new BoxGeometry(width, size[1], length, across, up, across);
	const position = shell.getAttribute('position');
	const axis = new Vector3(0, 1, 0);
	const point = new Vector3();
	for (let i = 0; i < position.count; i++) {
		point.fromBufferAttribute(position, i);
		position.setXYZ(i, ...point.applyAxisAngle(axis, point.y * rate).toArray());
	}
	return shell.translate(...center);
}
