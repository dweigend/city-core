/** Material library of the eco-hardware: renewable, mineral or salvaged, nothing fossil. */

/** Shader patterns of the opaque materials, as numbers in the `craft` attribute. */
export const FINISH = {
	plain: 0,
	strata: 1,
	char: 2,
	patina: 3,
	bamboo: 4,
	mycelium: 5,
	gravel: 6,
	soil: 7,
	glaze: 8,
	plant: 9
} as const;

/** Patterns of the translucent draw. */
export const GLASS = { culture: 0, solar: 1 } as const;

/** Body color and pattern of one material. */
export interface EcoPaint {
	/** 24-bit sRGB. */
	readonly hex: number;
	readonly finish: number;
}

/** All materials by name. */
export const ecoPaints = {
	terracotta: { hex: 0xc98360, finish: FINISH.strata },
	rammedEarth: { hex: 0xc6a173, finish: FINISH.strata },
	charredTimber: { hex: 0x4a423e, finish: FINISH.char },
	copper: { hex: 0xb0694a, finish: FINISH.patina },
	bamboo: { hex: 0xd0b06a, finish: FINISH.bamboo },
	mycelium: { hex: 0xeadfc6, finish: FINISH.mycelium },
	hempcrete: { hex: 0xcdbb95, finish: FINISH.mycelium },
	cork: { hex: 0xa97c52, finish: FINISH.mycelium },
	limestone: { hex: 0xdccfb2, finish: FINISH.plain },
	gravel: { hex: 0xcbbd9d, finish: FINISH.gravel },
	biochar: { hex: 0x5d4a3d, finish: FINISH.soil },
	hollow: { hex: 0x5a4636, finish: FINISH.plain },
	sageGlaze: { hex: 0x86a68f, finish: FINISH.glaze },
	clayGlaze: { hex: 0xd6936c, finish: FINISH.glaze },
	creamGlaze: { hex: 0xe9dcc0, finish: FINISH.glaze },
	barrel: { hex: 0xc47c5c, finish: FINISH.plain },
	barrelLid: { hex: 0xb46a4c, finish: FINISH.plain },
	plinth: { hex: 0xd3c4a4, finish: FINISH.plain },
	coping: { hex: 0xe2d6ba, finish: FINISH.plain },
	pipeCopper: { hex: 0x9d5a41, finish: FINISH.plain },
	zinc: { hex: 0x93a5a6, finish: FINISH.plain },
	gaugeGlass: { hex: 0xe6eee6, finish: FINISH.plain },
	moss: { hex: 0x7d9a3f, finish: FINISH.plant },
	fern: { hex: 0x5f9150, finish: FINISH.plant },
	succulent: { hex: 0x6fae9f, finish: FINISH.plant },
	blush: { hex: 0xd07a6c, finish: FINISH.plant },
	culture: { hex: 0x35b46b, finish: GLASS.culture },
	solarGlass: { hex: 0x2d7f83, finish: GLASS.solar }
} as const satisfies Record<string, EcoPaint>;
