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

/** All demos in display order within their category. */
export const demos: readonly Demo[] = [
	{
		slug: 'city_valley',
		category: 'city',
		title: 'Valley City',
		description: 'A river valley with two districts, streets, massing and skyways.',
		tags: ['terrain', 'grid', 'paths', 'bridge', 'seed', 'json']
	},
	{
		slug: 'facade_spectrum',
		category: 'facade',
		title: 'Spectrum Facades',
		description: 'Continuous cell facades that morph between nine presets on five shapes.',
		tags: ['envelope', 'grammar', 'lerp', 'chroma', 'parametric']
	},
	{
		slug: 'facade_recipes',
		category: 'facade',
		title: 'Recipe Facades',
		description: 'Five interchangeable design slots combined on five base volumes.',
		tags: ['envelope', 'grammar', 'preset', 'palette', 'brick', 'timber']
	}
];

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
