/** Public barrel for the headless `Envelope` grammar and orthogonal 5-slot recipe system. */

export { Envelope, type EnvelopeJSON, type EnvelopeOptions } from './envelope.ts';
export {
	type EdgeRole,
	type EnvelopeAttributes,
	type EnvelopeValue,
	type Orientation,
	type Scope,
	type ScopeContext,
	scopePoint
} from './envelope-scope.ts';
export {
	type EnvelopePlacement,
	EnvelopeSet,
	type EnvelopeSetJSON,
	type EnvelopeSetOptions
} from './envelope-set.ts';
export type {
	BoxInput,
	CylinderInput,
	EnvelopeVolume,
	PrimitiveVolumeInput,
	PrismInput,
	ProfileStation,
	PyramidInput,
	RingInput,
	SphereInput,
	TiersInput,
	TierVolume,
	VolumeInput
} from './envelope-volume.ts';
export { PART_KINDS } from './grammar-part.ts';
export type {
	EnvelopePreset,
	Finish as EnvelopeFinish,
	Palette,
	PartKind,
	PartOutput,
	PartRule,
	PickRule,
	RepeatRule,
	Rule as EnvelopeRule,
	RuleMap,
	SplitRule,
	StackLayer,
	StackRule,
	SurfacePattern,
	UseRule
} from './grammar-rules.ts';
export { defaultRecipes } from './recipe-catalog.ts';
export { RecipeLibrary } from './recipe-library.ts';
export { resolveRecipe } from './recipe-resolve.ts';
export {
	DEFAULT_RECIPE_SLOTS,
	type ParamRange,
	type ParamSpec,
	type Recipe,
	type RecipeQuery,
	type RecipeSlot,
	type ResolvedRecipe
} from './recipe-types.ts';
