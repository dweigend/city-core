/** Renderer-independent facade surface choices. */

/** Cladding families shared by facade grammars. */
export const CLADDING_KINDS = Object.freeze([
	'brick',
	'concrete',
	'plaster',
	'corrugated',
	'steel-panel'
] as const);

/** Named surface texture family. */
export type CladdingKind = (typeof CLADDING_KINDS)[number];

/** Optional appearance inputs interpreted by a grammar's renderer. */
export interface FacadeAppearance {
	/** Surface family applied to wall material slots. */
	readonly cladding?: CladdingKind;
	/** Grammar-specific color scheme name. */
	readonly palette?: string;
}
