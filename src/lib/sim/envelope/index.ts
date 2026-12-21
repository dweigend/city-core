/** Public barrel for the headless `Envelope` and `EnvelopeSet` nodes and their rule grammar. */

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
