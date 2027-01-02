/** Envelopes, facades, flora and complete scenes in gallery order. */
import type { Demo } from './demo-catalog.ts';

export const archEntries: readonly Omit<Demo, 'category'>[] = [
	{
		slug: 'envelope_surfaces',
		title: 'Surface Finishes',
		description: 'Paint a bare block and a Historic house with the same wall and roof finishes.',
		tags: ['palette', 'color', 'roughness', 'door']
	},
	{
		slug: 'envelope_stepped',
		title: 'Stepped Volume',
		description: 'Raise a house floor by floor to reveal two levels of terraces.',
		tags: ['setbacks', 'footprint', 'massing', 'steppedVolume']
	},
	{
		slug: 'envelope_overbuild',
		title: 'Rooftop Addition',
		description: 'Fit a Tube or Eco extension flush against a Historic street wall.',
		tags: ['seam', 'joint', 'capRole', 'baseRole', 'reuse']
	},
	{
		slug: 'envelope_foundry',
		title: 'Foundry Court',
		description: 'One bay width sets the rhythm of workshops and apartments around a courtyard.',
		tags: ['Industrial', 'Historic', 'EnvelopeSet', 'override']
	},
	{
		slug: 'envelope_instancing',
		title: '1,000 Buildings',
		description: 'Compare five facade grammars and bare volumes along the same avenue.',
		tags: ['LOD', 'prototype', 'budget', 'placements', 'EnvelopeSet']
	},
	{
		slug: 'facade_historic',
		title: 'Historic Facades',
		description: 'Morph between fourteen designs on a townhouse, palace, corner or street row.',
		tags: ['party', 'wall', 'warmth', 'arch']
	},
	{
		slug: 'facade_industrial',
		title: 'Industrial Facades',
		description: 'Fit steel frames, pipes and cladding to a hall, a silo or a row of factories.',
		tags: ['truss', 'palette', 'party', 'wall', 'shaft']
	},
	{
		slug: 'facade_brutalist',
		title: 'Brutalist Facades',
		description:
			'Sample seventeen concrete systems and blend a design toward any of sixty presets.',
		tags: ['lerp', 'morph', 'finish', 'glass']
	},
	{
		slug: 'facade_analytic',
		title: 'Analytic Relief',
		description:
			'Raymarch rounded openings, a Menger sponge or a twisting tower and inspect the mesh fallback.',
		tags: ['SDF', 'fillet', 'twist', 'Brutalist']
	},
	{
		slug: 'facade_eco',
		title: 'Eco Architecture',
		description: 'Try twenty structural systems on a box, a terraced building and a drum.',
		tags: ['finish', 'glow', 'greenery', 'presets']
	},
	{
		slug: 'facade_tube',
		title: 'Tube Architecture',
		description: 'Morph exposed ducts and frames between six designs on three building shapes.',
		tags: ['services', 'palette', 'glow', 'Pompidou']
	},

	{
		slug: 'facade_spectrum',
		title: 'Spectrum Facades',
		description: 'Continuous cell facades that morph between nine presets on five shapes.',
		tags: ['envelope', 'grammar', 'lerp', 'chroma', 'parametric']
	},
	{
		slug: 'facade_recipes',
		title: 'Recipe Facades',
		description: 'Five interchangeable design slots combined on five base volumes.',
		tags: ['envelope', 'grammar', 'preset', 'palette', 'brick', 'timber']
	},
	{
		slug: 'flora_meadow',
		title: 'Meadow',
		description: 'Grow trees, grass and flowers on a patch of open ground.',
		tags: ['wind', 'blossoms', 'season']
	},
	{
		slug: 'flora_landscape',
		title: 'Hillside Planting',
		description: 'Change the relief of a watershed beneath a stand of trees.',
		tags: ['terrain', 'slope', 'ground', 'years'],
		webgpuOnly: true
	},
	{
		slug: 'flora_house',
		title: 'Terrace Gardens',
		description: 'Change the setbacks of a house to see where roof gardens can grow.',
		tags: ['steppedVolume', 'decks', 'planting', 'floors']
	},
	{
		slug: 'flora_street',
		title: 'Green Street',
		description: 'Watch a planted street age through the seasons in four visual styles.',
		tags: ['gouache', 'solarpunk', 'moebius', 'riso', 'wind', 'dayOfYear']
	},

	{
		slug: 'scene_json',
		title: 'Save & Load',
		description: 'Saves a whole quarter as inputs and restores it without any loss.',
		tags: ['toJSON', 'fromJSON', 'serialize', 'buildings', 'flora', 'surfaces']
	},
	{
		slug: 'scene_lighting',
		title: 'Moving Light',
		description: 'Sun, exposure, sky and fog change live over two facades with equal finishes.',
		tags: ['setStage', 'setSun', 'shadow', 'dusk', 'historic', 'industrial']
	}
];
