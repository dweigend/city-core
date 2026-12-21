/**
 * TSL NodeMaterials for Skyways decks and indicators (cores, ports).
 * A8 cadence: colorMode, opacity, sectionY, and per-link loadTable are pure GPU uniforms.
 */

import { attribute, clamp, color, int, mix, select, type uniformArray } from 'three/tsl';
import { DoubleSide, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { SkywaysUniforms } from './skyway-style.ts';

/**
 * Live utilization slots (16 KiB of uniforms); slot 0 means unloaded. A layer holds at most 120
 * authored links, so this covers every practical network. Links beyond it stay uncolored.
 */
export const maxLoadSlots = 1024;

/** Shared TSL material reading live skywaysStyle uniforms and the uniformArray load table. */
export function skywayMaterial(
	style: SkywaysUniforms,
	loadNode: ReturnType<typeof uniformArray<'float'>>
): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({
		flatShading: true,
		roughness: 0.92,
		side: DoubleSide,
		transparent: true,
		depthTest: true,
		depthWrite: true,
		fog: false
	});
	const paint = attribute('paint', 'vec4');
	const data = attribute('skywayData', 'vec4');
	const shade = data.w;
	const gradeCol = gradePalette(data.x).mul(shade);
	const loadCol = loadPalette(loadNode.element(int(data.z))).mul(shade);
	const layerCol = layerPalette(int(data.y)).mul(shade);
	const mode = style.modeNode;
	material.colorNode = select(
		mode.equal(0),
		paint.rgb,
		select(mode.equal(1), gradeCol, select(mode.equal(2), loadCol, layerCol))
	);
	material.opacityNode = style.opacityNode;
	material.maskNode = style.sectionMask();
	return material;
}

/** Shared material for Skyway core rings and optional port plates, respecting sectionY cut. */
export function skywayIndicatorMaterial(style: SkywaysUniforms): MeshStandardNodeMaterial {
	const material = new MeshStandardNodeMaterial({
		flatShading: true,
		roughness: 0.95,
		side: DoubleSide,
		fog: false
	});
	material.colorNode = attribute('paint', 'vec4').rgb;
	material.maskNode = style.sectionMask();
	return material;
}

function gradePalette(norm: Node<'float'>) {
	const low = color(0x5a9c84);
	const mid = color(0xdba858);
	const high = color(0xc95f46);
	const t = clamp(norm, 0, 1);
	return select(t.lessThan(0.5), mix(low, mid, t.mul(2)), mix(mid, high, t.sub(0.5).mul(2)));
}

function loadPalette(util: Node<'float'>) {
	const idle = color(0xb7b2a7);
	const calm = color(0x3f9a92);
	const busy = color(0xe0a538);
	const full = color(0xd44646);
	const t = clamp(util, 0, 1);
	const active = select(
		t.lessThan(0.6),
		mix(calm, busy, t.div(0.6)),
		mix(busy, full, t.sub(0.6).div(0.4))
	);
	return select(util.lessThan(0), idle, active);
}

function layerPalette(index: Node<'int'>) {
	const mod = index.mod(4);
	return select(
		mod.equal(0),
		color(0x5c9e92),
		select(mod.equal(1), color(0xd88864), select(mod.equal(2), color(0x6d92b8), color(0xcfb15c)))
	);
}
