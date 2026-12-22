/** Procedural LOD 2 walls that repeat the authored openings, zoning, belts, piers and parapet. */

import { float, hash, mix, uniform, uv, vec2, vec4 } from 'three/tsl';
import { type Node, Vector4 } from 'three/webgpu';
import * as codes from '../../sim/grammars/industrial/industrial-mesh.ts';
import * as openings from '../../sim/grammars/industrial/industrial-opening-plan.ts';
import * as params from '../../sim/grammars/industrial/industrial-params.ts';
import { ROOF_PARAPET } from '../../sim/grammars/industrial/industrial-roof.ts';
import { STRUCTURE_SPECS } from '../../sim/grammars/industrial/industrial-structure.ts';
import { meta } from './facade-shading.ts';
import { groundShade, hashSalt } from './facade-surface.ts';
import { doorTone, roomColor } from './industrial-glass.ts';
import type { PaletteLookup } from './industrial-palettes.ts';

type Scalar = Node<'float'>;
type Vec2 = Node<'vec2'>;

const { Tone, Wall, WALL_CODES, WALL_STOREYS } = codes;
const { OPENING_RULES, PLINTH_SILL } = openings;
const ZONES = params.INDUSTRIAL_OPTIONS.zoning;
const SHAPES = ['rect', 'round', 'arch'] as const;
/** Mean shares of tinted reflection and of glazing bars narrower than a pixel in one pane. */
const PANE = { reflection: 0.25, bars: 0.24 } as const;
/** Highest sill, as a storey fraction, that is filled down to the floor by a dark spandrel. */
const MAX_SPANDREL = 0.2;

/** Owns the opening and structure uniforms of the distant walls (A8). */
export class DistantWall {
	/** Width ratio, widest width in meters, sill and head of regular and of exceptional cells. */
	private readonly regular = uniform(new Vector4());
	private readonly exception = uniform(new Vector4());
	/** `SHAPES` index of regular (x) and exceptional (y) cells, and the zoning index (z). */
	private readonly layout = uniform(new Vector4());
	/** Belt height, pier width and palette tone of the relief. */
	private readonly relief = uniform(new Vector4());

	/** Scene cadence: copies the authored proportions without touching geometry. */
	set({ openings: family, zoning, structure }: params.IndustrialParams): void {
		const regular = OPENING_RULES[family];
		const exception = OPENING_RULES[openings.ZONE_FAMILY[zoning] ?? family];
		this.regular.value.set(...ruleVector(regular));
		this.exception.value.set(...ruleVector(exception));
		const outlines = [regular, exception].map(({ shape }) => SHAPES.indexOf(shape));
		this.layout.value.set(outlines[0], outlines[1], ZONES.indexOf(zoning), 0);
		const { belt, pier, tone } = STRUCTURE_SPECS[structure];
		this.relief.value.set(belt, pier, Tone[tone], 0);
	}

	/** Albedo of one fragment. Takes the UV derivative `pixel`, so it may run inside a branch. */
	color(pixel: Vec2, palette: PaletteLookup, cladding: Scalar, seed: Scalar): Node<'vec3'> {
		const wall = wallCell();
		const { rule, shape, gate } = this.opening(wall);
		const based = wall.code.equal(Wall.plinth).or(wall.code.equal(Wall.gate));
		const plinth = wall.row.equal(0).and(based);
		const sill = plinth.and(gate.not()).select(rule.z.max(PLINTH_SILL), rule.z).toVar();
		const window = paneCover(wall, pixel, vec4(rule.xy, sill, rule.w).toVar(), shape);
		const room = hash(wall.column.mul(47).add(wall.row.mul(131)).add(hashSalt(seed)));
		const glass = mix(roomColor(room), palette('glass'), PANE.reflection);
		const leaf = gate.select(doorTone(palette), glass);
		const base = palette(plinth.select(float(Tone.plinth), float(Tone.wall)).add(0.5));
		const clad = base.mul(cladding).mul(groundShade());
		const filled = rule.x.greaterThan(0).and(sill.lessThan(MAX_SPANDREL)).and(plinth.not());
		const angular = filled.and(shape.notEqual(SHAPES.indexOf('round')));
		const low = periodicCover(wall.y, pixel.y, float(0), sill);
		const spandrel = angular.and(wall.row.lessThan(wall.storeys)).select(low, float(0));
		const shell = mix(clad, palette(Tone.infill), spandrel);
		const relief = palette(this.relief.z.add(0.5));
		const rise = wall.y.sub(wall.storeys).mul(meta.z).sub(ROOF_PARAPET);
		const coping = edgeCover(rise, pixel.y.mul(meta.z));
		const belted = mix(shell, relief, this.reliefCover(wall, pixel));
		const dressed = mix(belted, palette(Tone.trim), coping);
		return mix(dressed, mix(leaf, palette('frame'), PANE.bars), window);
	}

	/** Proportions, outline and gate flag of one cell after zoning. */
	private opening(wall: WallCell) {
		const zone = (name: (typeof ZONES)[number]) => this.layout.z.equal(ZONES.indexOf(name));
		const mirrored = wall.column.min(wall.bays.sub(1).sub(wall.column));
		const third = mirrored.mod(3).equal(2);
		const central = wall.column.mul(2).add(1).sub(wall.bays).abs().lessThanEqual(1);
		const grouped = zone('grouped-bays').and(wall.bays.greaterThan(2).and(third));
		const attic = zone('attic-crown').and(wall.row.equal(wall.storeys.sub(1)));
		const crown = wall.code.equal(Wall.crown);
		const exceptional = zone('stair-core').and(central).or(grouped).or(attic);
		const gate = wall.code.equal(Wall.gate).and(central).and(wall.row.equal(0));
		const authored = exceptional.select(this.exception, this.regular);
		const ribbon = vec4(...ruleVector(OPENING_RULES['curtain-ribbon']));
		const door = vec4(...ruleVector(OPENING_RULES.gate));
		const rule = gate.select(door, crown.select(ribbon, authored));
		const outline = exceptional.select(this.layout.y, this.layout.x);
		return { rule: rule.toVar(), shape: gate.or(crown).select(float(0), outline).toVar(), gate };
	}

	/** Coverage of floor belts, the eaves belt and the half piers at both ends of the wall. */
	private reliefCover(wall: WallCell, pixel: Vec2): Scalar {
		const belt = this.relief.x.div(meta.z);
		const belts = periodicCover(wall.y.add(belt.mul(0.5)), pixel.y, float(0), belt);
		const inside = wall.y.greaterThan(0.5).and(wall.y.lessThan(wall.storeys.add(belt)));
		const rate = pixel.x.mul(meta.y);
		const end = wall.bays.mul(0.5).sub(wall.x.abs()).mul(meta.y);
		const pier = this.relief.y.mul(0.5);
		const piers = edgeCover(pier.sub(end), rate).min(pier.div(rate.max(1e-4)));
		return inside.select(belts, float(0)).max(piers);
	}
}

/** Cell indices decoded from the packed wall code. */
function wallCell() {
	const { x, y } = uv();
	const packed = meta.w.round().toVar();
	const counts = packed.div(WALL_CODES).floor().toVar();
	const code = packed.sub(counts.mul(WALL_CODES)).toVar();
	const bays = counts.div(WALL_STOREYS).floor().toVar();
	const storeys = counts.sub(bays.mul(WALL_STOREYS)).toVar();
	const lane = x.add(bays.mul(0.5)).toVar();
	const column = lane.floor().clamp(0, bays.sub(1)).toVar();
	const row = y.floor().toVar();
	return { code, bays, storeys, lane, column, row, x, y };
}
type WallCell = ReturnType<typeof wallCell>;

/** Area coverage of the cell's pane, cut to a circle or a round head up close. */
function paneCover(wall: WallCell, pixel: Vec2, rule: Node<'vec4'>, shape: Scalar): Scalar {
	const round = shape.equal(SHAPES.indexOf('round'));
	const arch = shape.equal(SHAPES.indexOf('arch'));
	const height = rule.w.sub(rule.z).mul(meta.z);
	const full = rule.x.mul(meta.y).min(rule.y);
	const width = round.select(full.min(height), full).toVar();
	const middle = rule.z.add(rule.w).mul(0.5);
	const rise = round.select(width, height).div(meta.z);
	const sill = round.select(middle.sub(rise.mul(0.5)), rule.z);
	const share = width.div(meta.y);
	const across = periodicCover(wall.lane, pixel.x, float(0.5).sub(share.mul(0.5)), share);
	const up = periodicCover(wall.y, pixel.y, sill, rise);
	const radius = width.mul(0.5);
	const spring = round.select(middle.mul(meta.z), rule.w.mul(meta.z).sub(radius));
	const beside = wall.lane.sub(wall.column).sub(0.5).mul(meta.y);
	const local = vec2(beside, wall.y.fract().mul(meta.z).sub(spring));
	const smear = pixel.x.mul(meta.y).max(pixel.y.mul(meta.z));
	const curved = round.or(arch.and(local.y.greaterThan(0)));
	const outline = curved.select(edgeCover(radius.sub(local.length()), smear), float(1));
	return wall.row.lessThan(wall.storeys).select(across.mul(up).mul(outline), float(0));
}

/** Exact pixel coverage of the interval `[start, start + width]` repeated at every whole number. */
function periodicCover(position: Scalar, rate: Scalar, start: Scalar, width: Scalar): Scalar {
	const pixel = rate.max(1e-3).toVar();
	const half = pixel.mul(0.5);
	const covered = (at: Scalar) => at.floor().mul(width).add(at.fract().sub(start).clamp(0, width));
	const area = covered(position.add(half)).sub(covered(position.sub(half)));
	return area.div(pixel).clamp();
}

/** Pixel coverage of the side of an edge where `distance` is positive. */
function edgeCover(distance: Scalar, rate: Scalar): Scalar {
	return distance.div(rate.max(1e-4)).add(0.5).clamp();
}

function ruleVector({ ratio, maxWidth, sill, head }: openings.OpeningRule) {
	return [ratio, maxWidth, sill, head] as const;
}
