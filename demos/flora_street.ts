/** Follow a planted street through the seasons. Try ?style=riso&day=285&years=8&seed=3 */
import { Envelope, Flora, type FloraStyleName, grammars } from 'city-core';
import { createCityTemplate } from 'city-template';

const query = new URLSearchParams(location.search);
function number(key: string, fallback: number, max: number): number {
	const value = Number.parseFloat(query.get(key) ?? '');
	return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback;
}
const styles: readonly FloraStyleName[] = ['gouache', 'solarpunk', 'moebius', 'riso'];
const startStyle = styles.find((name) => name === query.get('style')) ?? 'gouache';
const season = { dayOfYear: number('day', 142, 365), years: number('years', 22, 30) };
const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Green street',
	seed: Math.round(number('seed', 7, 0xffffffff)),
	ground: { color: 0xd9cfbb, y: -0.03 },
	stage: { toneMapping: 'none', background: 0xf1ebdd },
	camera: { position: [15, 10, 39], target: [0, 6, 1] }
});
const fronts = [
	grammars.recipes.resolve('limestone-classic', { seed: scene.seed }),
	grammars.historic.resolve('berliner-gruenderzeit'),
	grammars.recipes.resolve('timber-screen', { seed: (scene.seed + 1) >>> 0 })
];
const houses = fronts.map((design, i) => {
	const x = (i - 1.5) * 10;
	return new Envelope({
		name: `house-${i}`,
		...design,
		roofs: true,
		volume: {
			ring: [
				[x, 5],
				[x + 10, 5],
				[x + 10, -5],
				[x, -5]
			],
			bottomY: 0,
			topY: [10, 13.6, 10][i],
			edgeRoles: ['street', i === 2 ? 'side' : 'party', 'court', i === 0 ? 'side' : 'party']
		}
	});
});
const flora = new Flora({ name: 'street', ...season });
scene.add(...houses, flora);

const look = renderer.floraStyle;
look.style = startStyle;
look.dayOfYear = season.dayOfYear;
look.years = season.years;

// Style, season, succession year, abstraction and wind all update live (A8) without replanning.
gui.add(look, 'style', [...styles]);
gui.add(season, 'dayOfYear', 0, 365, 1).onChange((day: number) => {
	look.dayOfYear = day;
});
gui.add(season, 'years', 0, 30, 0.5).onChange((years: number) => {
	look.years = years;
});
gui.add(look, 'abstraction', 0, 1, 0.01);
gui.add(look, 'wind', 0, 1.5, 0.01);

export { dispose };
