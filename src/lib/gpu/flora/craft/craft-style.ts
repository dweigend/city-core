/** Live look of all flora materials: style weights, abstraction and one shared output stage (A8). */

import {
	cameraPosition,
	diffuseColor,
	Fn,
	float,
	If,
	mix,
	output,
	positionWorld,
	uniform,
	vec4
} from 'three/tsl';
import { Color, type Node } from 'three/webgpu';
import type { ShadowReceiver } from '../../shadow-receiver.ts';
import { type InkInput, inkedLight } from './style-ink.ts';
import { paperTooth, risoLight, sunlitCraft } from './style-print.ts';

/** Looks in menu order. In `gouache` all style weights are zero. */
export const floraStyles = ['gouache', 'solarpunk', 'moebius', 'riso'] as const;
/** Finish of all plants, water and eco-hardware. */
export type FloraStyleName = (typeof floraStyles)[number];

/** Distances in meters over which printed styles fade into the paper. */
const HAZE = { near: 60, far: 150 } as const;
const PAPER = 0xf1ebdd;

/** Drawing hints of one surface. */
export interface CraftFinish {
	/** `1` on organ outlines that the ink styles draw, such as a leaf rim. */
	readonly contour?: Node<'float'>;
	/** Curved bodies get an ink rim and a light rim. Flat ones would darken as a whole. */
	readonly isRound?: boolean;
	/** Share of pen hatching and halftone in [0, 1]. Small organs need little. */
	readonly hatch?: number;
}

/** Style uniforms of one renderer. Switching a look changes no pipeline and no buffer. */
export class CraftUniforms {
	/** Weights in {0, 1}; at most one is set. */
	readonly solarpunk = uniform(0);
	readonly moebius = uniform(0);
	readonly riso = uniform(0);
	/** Graphic simplification in [0, 1]. */
	readonly abstraction = uniform(0);
	private readonly paper = uniform(new Color(PAPER));

	/** Shares the shadow lookup of the owning renderer. */
	constructor(readonly shadowReceiver: ShadowReceiver) {}

	/** Selects the look of all materials that read these uniforms. */
	select(style: FloraStyleName): void {
		this.solarpunk.value = Number(style === 'solarpunk');
		this.moebius.value = Number(style === 'moebius');
		this.riso.value = Number(style === 'riso');
	}

	/** Output stage of one material. It reads the lit color, so cast shadows are hatched as well. */
	output({ contour = float(0), isRound = false, hatch = 1 }: CraftFinish = {}): Node<'vec4'> {
		return Fn(() => {
			const lit = output.rgb;
			const styled = lit.toVar();
			const printed = this.solarpunk.add(this.moebius).add(this.riso);
			If(printed.lessThan(0.5), () => {
				styled.assign(lit.mul(paperTooth().mul(0.035).add(1)));
			}).Else(() => {
				const pigment = diffuseColor.rgb;
				const light = luminance(lit).div(luminance(pigment).max(0.02));
				const shade = light.smoothstep(0.36, 0.6).oneMinus().toVar();
				styled.assign(this.print({ lit, pigment, shade, contour, isRound, hatch }));
				const away = cameraPosition.distance(positionWorld).smoothstep(HAZE.near, HAZE.far);
				styled.assign(mix(styled, this.paper, away));
			});
			return vec4(styled, output.a);
		})();
	}

	/** Runs only the selected printed style. */
	private print(surface: InkInput): Node<'vec3'> {
		return Fn(() => {
			const styled = surface.lit.toVar();
			If(this.solarpunk.greaterThan(0.5), () => {
				styled.assign(sunlitCraft(surface));
			})
				.ElseIf(this.moebius.greaterThan(0.5), () => {
					styled.assign(inkedLight(surface));
				})
				.Else(() => {
					styled.assign(risoLight(surface));
				});
			return styled;
		})();
	}
}

/** Rec. 709 luminance of a linear color. */
export function luminance(rgb: Node<'vec3'>): Node<'float'> {
	return rgb.x.mul(0.2126).add(rgb.y.mul(0.7152)).add(rgb.z.mul(0.0722));
}
