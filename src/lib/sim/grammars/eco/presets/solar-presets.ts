/** Solar designs: photovoltaic sawteeth, algae photobioreactors and climate galleries. */

import { designFor } from './design-for.ts';

const bipvSawtooth = designFor('bipv-sawtooth');
const algaePbr = designFor('algae-pbr');
const solarGallery = designFor('solar-gallery');

/** The primary design of each system, then its catalog studies. */
export const SOLAR_PRESETS = {
	/** G10 v05: moderate tilt in staggered courses. */
	'bipv-sawtooth': bipvSawtooth({
		pattern: 'diamond',
		field: 'down',
		bay: 4.8,
		depth: 0.8,
		solid: 0.55,
		activity: 0.5,
		greenery: 0.2,
		gradient: 0.3,
		crown: 'canopy',
		tone: 0.4
	}),
	/** G10 v01: nearly flush, aligned shingles. */
	'flush-solar-shingles': bipvSawtooth({
		pattern: 'vertical',
		field: 'east',
		bay: 4.2,
		depth: 0.5,
		solid: 0.6,
		activity: 0.15,
		greenery: 0.1,
		gradient: 0.3,
		crown: 'pitch',
		finish: 'solarpunk',
		tone: 0.35
	}),
	/** G10 v04: steep steps that turn to the sun. */
	'steep-solar-steps': bipvSawtooth({
		pattern: 'vertical',
		field: 'sun',
		bay: 5.6,
		depth: 1.2,
		solid: 0.5,
		activity: 0.95,
		greenery: 0.3,
		gradient: 0.6,
		base: 'piloti',
		crown: 'canopy',
		finish: 'solarpunk',
		tone: 0.4
	}),
	/** G11 v01: vertical tubes per storey. */
	'algae-pbr': algaePbr({
		pattern: 'vertical',
		field: 'sun',
		bay: 4.8,
		depth: 0.8,
		solid: 0.45,
		activity: 0.6,
		greenery: 0.3,
		gradient: 0.3,
		crown: 'overhang',
		tone: 0.45,
		glow: 0.16
	}),
	/** G11 v02: serpentine tubes over two storeys. */
	'serpentine-reactor': algaePbr({
		pattern: 'serpentine',
		field: 'east',
		bay: 6,
		order: 2,
		depth: 0.9,
		solid: 0.42,
		activity: 0.75,
		greenery: 0.4,
		gradient: 0.7,
		base: 'piloti',
		crown: 'greenhouse',
		finish: 'solarpunk',
		tone: 0.45,
		glow: 0.2
	}),
	/** G11 v09: lens-shaped reactor fields. */
	'algae-lens': algaePbr({
		pattern: 'lens',
		field: 'east',
		bay: 6,
		order: 2,
		depth: 0.9,
		solid: 0.48,
		activity: 0.85,
		greenery: 0.4,
		gradient: 0.8,
		crown: 'greenhouse',
		finish: 'solarpunk',
		tone: 0.5,
		glow: 0.22
	}),
	/** G20 v01: timber core behind a steel gallery with awnings. */
	'solar-gallery': solarGallery({
		pattern: 'vertical',
		field: 'sun',
		bay: 4.8,
		depth: 1.6,
		solid: 0.45,
		activity: 0.6,
		greenery: 0.5,
		gradient: 0.3,
		base: 'terrace',
		crown: 'park',
		finish: 'solarpunk',
		tone: 0.6
	}),
	/** G20 v02: double awnings alternating with trellis. */
	'double-awning-gallery': solarGallery({
		pattern: 'diamond',
		field: 'sun',
		bay: 5.4,
		order: 2,
		depth: 1.8,
		solid: 0.4,
		activity: 0.9,
		greenery: 0.7,
		gradient: 0.5,
		base: 'piloti',
		crown: 'canopy',
		finish: 'timber',
		tone: 0.55
	}),
	/** G20 v03: narrow open balconies with sparse awnings. */
	'quiet-gallery': solarGallery({
		pattern: 'vertical',
		field: 'west',
		bay: 4,
		depth: 1.4,
		solid: 0.55,
		activity: 0.3,
		greenery: 0.25,
		gradient: 0.2,
		base: 'plinth',
		crown: 'overhang',
		tone: 0.45
	})
};
