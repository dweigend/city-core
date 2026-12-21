/** Procedural LOD 2 walls that repeat the authored openings, zoning, belts, piers and parapet. */

import { float, hash, mix, uniform, vec2, vec4 } from 'three/tsl';
import { type Node, Vector4 } from 'three/webgpu';
import {
	GATE_RULE,
	OPENING_RULES,
	type OpeningRule,
	PLINTH_SILL,
	ZONE_FAMILY
} from '../../sim/grammars/industrial/industrial-opening-rules.ts';
import {
	INDUSTRIAL_OPTIONS,
	type IndustrialParams
} from '../../sim/grammars/industrial/industrial-params.ts';
import { ROOF_PARAPET } from '../../sim/grammars/industrial/industrial-roof.ts';
import { STRUCTURE_SPECS } from '../../sim/grammars/industrial/industrial-structure-spec.ts';
import {
	INDUSTRIAL_TONE as Tone,
	INDUSTRIAL_WALL_CODES as WALL_CODES,
	INDUSTRIAL_WALL_STOREYS as WALL_STOREYS,
	INDUSTRIAL_WALL as Wall
} from '../../sim/grammars/industrial/industrial-surfaces.ts';
import { groundShade, hashSalt } from './facade-surface.ts';
import { doorTone, roomColor } from './industrial-glass.ts';
import type { IndustrialPalette } from './industrial-palettes.ts';

type Scalar = Node<'float'>;
type Flag = Node<'bool'>;

/** Interpolated inputs of one distant fragment. */
interface DistantInput {
	/** `Role.distant`, bay and storey size in meters, packed wall code. */
	readonly meta: Node<'vec4'>;
	/** Bays from the wall's centerline and storeys from its base, with their screen derivative. */
	readonly cells: Node<'vec2'>;
	readonly pixel: Node<'vec2'>;
	readonly palette: IndustrialPalette['lookup'];
	readonly cladding: Scalar;
	readonly seed: Scalar;
}

const SHAPES = ['rect', 'round', 'arch'] as const satisfies readonly OpeningRule['shape'][];
/** Mean share of tinted reflection over the lit room, matching the parallax panes. */
const REFLECTION_SHARE = 0.25;
/** Highest sill, as a storey fraction, that is filled down to the floor by a dark spandrel. */
const MAX_SPANDREL = 0.2;
/** Share of a pane covered by glazing bars and its rim, which are narrower than a pixel here. */
const BAR_SHARE = 0.24;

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
	set({ openings, zoning, structure }: IndustrialParams): void {
		const [regular, exception] = [openings, ZONE_FAMILY[zoning] ?? openings].map(
			(family) => OPENING_RULES[family]
		);
		this.regular.value.set(...ruleVector(regular));
		this.exception.value.set(...ruleVector(exception));
		const zone = INDUSTRIAL_OPTIONS.zoning.indexOf(zoning);
		this.layout.value.set(SHAPES.indexOf(regular.shape), SHAPES.indexOf(exception.shape), zone, 0);
		const { belt, pier, tone } = STRUCTURE_SPECS[structure];
		this.relief.value.set(belt, pier, Tone[tone], 0);
	}

	/** Albedo of one fragment. Takes no derivatives, so it may run inside a branch. */
	color({ meta, cells, pixel, palette, cladding, seed }: DistantInput): Node<'vec3'> {
		const wall = wallCell(meta, cells);
		const { rule, shape, gate } = this.opening(wall);
		const plinth = wall.row
			.equal(0)
			.and(wall.code.equal(Wall.plinth).or(wall.code.equal(Wall.gate)));
		const sill = plinth.and(gate.not()).select(rule.z.max(PLINTH_SILL), rule.z).toVar();
		const window = paneCover(meta, wall, pixel, vec4(rule.xy, sill, rule.w).toVar(), shape);
		const room = hash(wall.column.mul(47).add(wall.row.mul(131)).add(hashSalt(seed)));
		const glass = mix(roomColor(room), palette('glass'), REFLECTION_SHARE);
		const leaf = gate.select(doorTone(palette(Tone.metal), palette(Tone.trim)), glass);
		const base = palette(plinth.select(float(Tone.plinth), float(Tone.wall)).add(0.5));
		const clad = base.mul(cladding).mul(groundShade());
		const filled = rule.x.greaterThan(0).and(sill.lessThan(MAX_SPANDREL)).and(plinth.not());
		const spandrel = filled
			.and(shape.notEqual(SHAPES.indexOf('round')))
			.and(wall.row.lessThan(wall.storeys))
			.select(periodicCover(wall.y, pixel.y, float(0), sill), float(0));
		const shell = mix(clad, palette(Tone.infill), spandrel);
		const relief = palette(this.relief.z.add(0.5));
		const coping = edgeCover(
			cells.y.sub(wall.storeys).mul(meta.z).sub(ROOF_PARAPET),
			pixel.y.mul(meta.z)
		);
		const dressed = mix(
			mix(shell, relief, this.reliefCover(meta, wall, pixel)),
			palette(Tone.trim),
			coping
		);
		return mix(dressed, mix(leaf, palette('frame'), BAR_SHARE), window);
	}

	/** Proportions, outline and gate flag of one cell after zoning. */
	private opening(wall: WallCell) {
		const zone = (name: IndustrialParams['zoning']) =>
			this.layout.z.equal(INDUSTRIAL_OPTIONS.zoning.indexOf(name));
		const mirrored = wall.column.min(wall.bays.sub(1).sub(wall.column));
		const central = wall.column.mul(2).add(1).sub(wall.bays).abs().lessThanEqual(1);
		const blind = wall.bays.greaterThan(2).and(mirrored.mod(3).equal(2));
		const attic = wall.row.equal(wall.storeys.sub(1));
		const crown = wall.code.equal(Wall.crown);
		const exceptional = zone('stair-core')
			.and(central)
			.or(zone('grouped-bays').and(blind))
			.or(zone('attic-crown').and(attic));
		const gate = wall.code.equal(Wall.gate).and(central).and(wall.row.equal(0));
		const authored = exceptional.select(this.exception, this.regular);
		const ribbon = constantRule(OPENING_RULES['curtain-ribbon']);
		const rule = gate.select(constantRule(GATE_RULE), crown.select(ribbon, authored));
		const outline = exceptional.select(this.layout.y, this.layout.x);
		return { rule: rule.toVar(), shape: gate.or(crown).select(float(0), outline).toVar(), gate };
	}

	/** Coverage of floor belts, the eaves belt and the half piers at both ends of the wall. */
	private reliefCover(meta: Node<'vec4'>, wall: WallCell, pixel: Node<'vec2'>): Scalar {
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
function wallCell(meta: Node<'vec4'>, cells: Node<'vec2'>) {
	const packed = meta.w.round().toVar();
	const counts = packed.div(WALL_CODES).floor().toVar();
	const code = packed.sub(counts.mul(WALL_CODES)).toVar();
	const bays = counts.div(WALL_STOREYS).floor().toVar();
	const storeys = counts.sub(bays.mul(WALL_STOREYS)).toVar();
	const lane = cells.x.add(bays.mul(0.5)).toVar();
	const column = lane.floor().clamp(0, bays.sub(1)).toVar();
	const row = cells.y.floor().toVar();
	return { code, bays, storeys, lane, column, row, x: cells.x, y: cells.y };
}
type WallCell = ReturnType<typeof wallCell>;

/** Area coverage of the cell's pane, cut to a circle or a round head up close. */
function paneCover(
	meta: Node<'vec4'>,
	wall: WallCell,
	pixel: Node<'vec2'>,
	rule: Node<'vec4'>,
	shape: Scalar
): Scalar {
	const round: Flag = shape.equal(SHAPES.indexOf('round'));
	const arch: Flag = shape.equal(SHAPES.indexOf('arch'));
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
	const local = vec2(
		wall.lane.sub(wall.column).sub(0.5).mul(meta.y),
		wall.y.fract().mul(meta.z).sub(spring)
	);
	const smear = pixel.x.mul(meta.y).max(pixel.y.mul(meta.z));
	const curved = round.or(arch.and(local.y.greaterThan(0)));
	const outline = curved.select(edgeCover(radius.sub(local.length()), smear), float(1));
	return wall.row.lessThan(wall.storeys).select(across.mul(up).mul(outline), float(0));
}

/** Exact pixel coverage of the interval `[start, start + width]` repeated at every whole number. */
function periodicCover(position: Scalar, rate: Scalar, start: Scalar, width: Scalar): Scalar {
	const pixel = rate.max(1e-3).toVar();
	const covered = (at: Scalar) => at.floor().mul(width).add(at.fract().sub(start).clamp(0, width));
	const half = pixel.mul(0.5);
	return covered(position.add(half))
		.sub(covered(position.sub(half)))
		.div(pixel)
		.clamp();
}

/** Pixel coverage of the side of an edge where `distance` is positive. */
function edgeCover(distance: Scalar, rate: Scalar): Scalar {
	return distance.div(rate.max(1e-4)).add(0.5).clamp();
}

function ruleVector({ ratio, maxWidth, sill, head }: OpeningRule) {
	return [ratio, maxWidth, sill, head] as const;
}

function constantRule(rule: OpeningRule): Node<'vec4'> {
	return vec4(...ruleVector(rule));
}
