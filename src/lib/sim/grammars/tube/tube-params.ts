/** Public parameters of the tube grammar: six structure sliders and three live looks. */

/** Live color schemes that the shader maps onto the `TUBE_COLOR` slots. */
export const TUBE_PALETTES = Object.freeze([
	'pompidou',
	'crimson',
	'yellow-steel',
	'industrial-navy',
	'monochrome',
	'ochre-steel'
] as const);
export type TubePalette = (typeof TUBE_PALETTES)[number];

/** Complete authored coordinates of one tube design; the solver derives everything else. */
export interface TubeParams {
	/** Exoskeleton from none (`0`) over a braced bay frame (`0.6`) to a mega-braced cage (`1`). */
	readonly frame: number;
	/** Exposed services from none (`0`) over many risers (`0.6`) to few bold trunks (`1`). */
	readonly ducts: number;
	/** Envelope from dark glass (`0`) over milky flutes (`0.45`) and pleats (`0.8`) to color bays (`1`). */
	readonly skin: number;
	/** Circulation: none (`0`), drums (`0.3`), zigzag stairs (`0.65`) or an escalator (`1`). */
	readonly transit: number;
	/** Volume from flat (`0`) over a rich roofscape (`0.35`) to projecting rooms (`1`). */
	readonly cantilever: number;
	/** Target structural bay in meters, `[2.8, 6]`. */
	readonly bay: number;
	/** Live color scheme. */
	readonly palette: TubePalette;
	/** Live finish from matte (`0`) to weathered satin metal (`1`). */
	readonly finish: number;
	/** Live interior glow of windows and capsules, `[0, 1]`. */
	readonly glow: number;
}

/** Default design of the grammar. */
export const TUBE_DEFAULTS: Readonly<TubeParams> = Object.freeze({
	frame: 0.6,
	ducts: 0.6,
	skin: 0.04,
	transit: 1,
	cantilever: 0.2,
	bay: 4,
	palette: 'pompidou',
	finish: 0.35,
	glow: 0.35
});

/** Completes a partial design with the defaults, without validating it. */
export function tubeDesign(patch: Partial<TubeParams> = {}): TubeParams {
	return { ...TUBE_DEFAULTS, ...patch };
}
