/** Lists every demo of the gallery with its category. Each slug names one file in demos/. */

/** Gallery sections in display order, with their headings. */
export const demoCategories = {
	city: 'City',
	terrain: 'Terrain',
	grid: 'Grid',
	space: 'Space',
	skyways: 'Skyways',
	envelope: 'Envelope',
	facade: 'Facade',
	flora: 'Flora',
	scene: 'Scene'
} as const;

/** Stable key of a gallery section. */
export type DemoCategory = keyof typeof demoCategories;

/** One demo as shown in the gallery. */
export interface Demo {
	/** File name in demos/ without its extension, e.g. `city_valley`. Also names the thumbnail. */
	readonly slug: `${DemoCategory}_${string}`;
	readonly category: DemoCategory;
	readonly title: string;
	/** One sentence on what the scene shows. */
	readonly description: string;
	/** Extra search terms that appear in neither title nor description. */
	readonly tags: readonly string[];
	/** The scene cannot run on the WebGL2 fallback. */
	readonly webgpuOnly?: boolean;
}

/** Display order within each category. The slug prefix names the category. */
const entries: readonly Omit<Demo, 'category'>[] = [
	{
		slug: 'city_valley',
		title: 'Valley City',
		description: 'A river valley with two districts, streets, massing and skyways.',
		tags: ['terrain', 'grid', 'paths', 'bridge', 'seed', 'json']
	},
	{
		slug: 'city_streets',
		title: 'River Streets',
		description: 'A car-free street network that follows the cells of three river districts.',
		tags: ['paths', 'flow', 'heat', 'bridge', 'quay', 'blocks', 'superblock']
	},
	{
		slug: 'city_crossings',
		title: 'River Crossings',
		description: 'One bridge budget decides whether both banks of a river stay connected.',
		tags: ['paths', 'bridgeSpan', 'unreachable', 'landmass', 'clip']
	},
	{
		slug: 'city_square',
		title: 'City Square',
		description: 'Turns one block into a plaza and widens one street while the rest stays fixed.',
		tags: ['paths', 'scope', 'override', 'parcel', 'local edit']
	},
	{
		slug: 'city_ports',
		title: 'Massing & Ports',
		description: 'Stepped buildings with every door, deck, roof and ground port they derive.',
		tags: ['setbacks', 'terrace', 'core', 'floors', 'docking']
	},
	{
		slug: 'city_zoning',
		title: 'Height Zoning',
		description: 'A ceiling point raises towers and switches their facades from Historic to Eco.',
		tags: ['space', 'buildings', 'styles', 'minFloors', 'roof limit', 'skyline']
	},
	{
		slug: 'terrain_river',
		title: 'River Landscape',
		description: 'A seeded watershed with terraces, a wandering river and an adapting grid.',
		tags: ['contours', 'sea', 'shore', 'morph', 'mobility', 'clock'],
		webgpuOnly: true
	},
	{
		slug: 'terrain_horizon',
		title: 'Endless Horizon',
		description: 'A flight over ground that the GPU streams in around the camera.',
		tags: ['infinite', 'tiles', 'streaming', 'fog', 'flight'],
		webgpuOnly: true
	},
	{
		slug: 'terrain_replay',
		title: 'River Replay',
		description: 'Restores a migrated river from JSON and replays it to the identical result.',
		tags: ['tick', 'mobility', 'deterministic', 'cellAt', 'save'],
		webgpuOnly: true
	},
	{
		slug: 'grid_patterns',
		title: 'Grid Patterns',
		description: 'Ten cell patterns in two districts that share one welded seam.',
		tags: [
			'square',
			'hex',
			'triangle',
			'polar',
			'voronoi',
			'quad',
			'polygons',
			'bands',
			'contour',
			'cartesian'
		],
		webgpuOnly: true
	},
	{
		slug: 'grid_picking',
		title: 'Grid Picking',
		description: 'Point at the ground and read the key, district, area and neighbors of a cell.',
		tags: ['raycaster', 'hover', 'click', 'cellAt', 'select'],
		webgpuOnly: true
	},
	{
		slug: 'grid_volumes',
		title: 'Grid Volumes',
		description: 'Three bare prototypes repeated as instances on the cells of a grid.',
		tags: ['EnvelopeSet', 'instancing', 'placements', 'prototype', 'surfaces']
	},
	{
		slug: 'space_basic',
		title: 'Hello Space',
		description: 'The smallest Space scene, with one point query and its neighbors.',
		tags: ['stack', 'voronoi3d', 'bcc', 'fcc', 'minimal', 'cellAt']
	},
	{
		slug: 'space_ceiling',
		title: 'Space Ceiling',
		description: 'Two lattices share seam portals below one ceiling that you can shape.',
		tags: ['voronoi3d', 'bcc', 'section', 'contours', 'height limit']
	},
	{
		slug: 'space_subsoil',
		title: 'Space in the Slope',
		description: 'Three lattices fill a hillside that is cut open to show its buried cells.',
		tags: ['terrain', 'section', 'basement', 'volume', 'stack', 'bcc', 'voronoi3d']
	},
	{
		slug: 'skyways_patterns',
		title: 'Skyway Patterns',
		description: 'Gallery, spine, spiral, tags and requests, alone or stacked and audited.',
		tags: ['bridge', 'ramp', 'clearance', 'audit', 'layer']
	},
	{
		slug: 'skyways_priority',
		title: 'Skyway Priority',
		description: 'Two layers compete for the same facades, and their order decides the result.',
		tags: ['gallery', 'tags', 'reservation', 'audit', 'siblings']
	},
	{
		slug: 'skyways_probe',
		title: 'Skyway Probe',
		description: 'Checks a link between two doors before an adapter builds it.',
		tags: ['request', 'report', 'feasible', 'reason', 'needs-core']
	},
	{
		slug: 'skyways_live',
		title: 'Live Skyways',
		description: 'A travel simulation requests, loads and widens links in a growing network.',
		tags: ['host', 'load', 'demand', 'trips', 'topology']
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

/** All demos in display order within their category. */
export const demos: readonly Demo[] = entries.map((entry) => {
	return { ...entry, category: entry.slug.split('_')[0] as DemoCategory };
});

/** Finds a demo by its route parameter, or undefined for an unknown slug. */
export function findDemo(slug: string): Demo | undefined {
	return demos.find((demo) => demo.slug === slug);
}

/** Demos that contain every word of the query, optionally limited to one category. */
export function filterDemos(query: string, category: DemoCategory | null = null): Demo[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return demos.filter((demo) => {
		if (category && demo.category !== category) return false;
		const { slug, title, description, tags } = demo;
		const text = [slug, demoCategories[demo.category], title, description, ...tags].join(' ');
		return words.every((word) => text.toLowerCase().includes(word));
	});
}

/** Narrows an untrusted query parameter to a category, or null. */
export function parseCategory(value: string | null): DemoCategory | null {
	if (value === null || !Object.hasOwn(demoCategories, value)) return null;
	return value as DemoCategory;
}
