/** Diverts marked walks from low bridgeheads to the ramp foot, preserving higher underpasses. */

import { MathUtils, Vector2 } from 'three/webgpu';
import {
	distance,
	dot,
	type Edge,
	midpoint,
	mix,
	type Point,
	parameter,
	subtract,
	turn
} from '../sim/grid/planar-geometry.ts';
import { offset } from '../sim/paths/bridge-axis.ts';
import type { Bridgehead } from '../sim/paths/bridge-seats.ts';
import { across, type Junction, type Street } from '../sim/paths/street-graph.ts';
import type { Hub, Mouth } from './ribbon-hubs.ts';
import type { Band } from './ribbon-selection.ts';

interface Attachment {
	readonly hub: Hub;
	readonly mouth?: Mouth;
}

/** One in-progress drawing, indexed by oriented street end. */
export interface WalkLayout {
	readonly hubs: Hub[];
	readonly chosen: Map<Street, Band>;
	readonly ends: Map<number, Attachment>;
	readonly held: Set<Junction>;
}

const margin = { zone: 11, clearance: 0.25, overlap: 0.25, trim: 4, grounded: 3 };

/** Index shared by an ordinary strip and its possible replacement at a ramp. */
export function endIndex(edge: Street, node: Junction): number {
	return 2 * edge.index + Number(node === edge.to);
}

/** Redirects arrivals before pruning the remaining unsupported ends. */
export function fitRamps(heads: readonly Bridgehead[], layout: WalkLayout): void {
	const low = heads.filter((head) => head.low);
	if (!low.length) return;
	for (const head of low) gather(head, layout);
	const point = (edge: Street, node: Junction) => {
		const end = layout.ends.get(endIndex(edge, node));
		return (end?.mouth ?? end?.hub ?? layout.hubs[node.index]).point.toArray();
	};
	for (const [edge, band] of layout.chosen) {
		const start = point(edge, edge.from);
		const end = point(edge, edge.to);
		if (!low.some((head) => beneath(head, start, end, band.half))) continue;
		layout.chosen.delete(edge);
		detach(layout.ends.get(endIndex(edge, edge.from)));
		detach(layout.ends.get(endIndex(edge, edge.to)));
	}
}

/** Checks only the closer half of the raised slab. The opposite landing may be passable. */
function beneath(head: Bridgehead, start: Point, end: Point, half: number): boolean {
	const { deck, seat } = head;
	const length = deck.sections[deck.sections.length - 1].at;
	const middle = midpoint(start, end);
	const radius = distance(start, end) / 2 + half;
	if (distance(seat.point, middle) > radius + length / 2 + Math.max(seat.half, deck.width))
		return false;
	return deck.sections.some((section, i) => {
		const next = deck.sections[i + 1];
		if (!next || section.at < margin.grounded || next.at > length - margin.grounded) return false;
		if (section.at > length / 2 !== seat.at > 0) return false;
		const reach = section.half + 2 * (next.at - section.at);
		if (distance(section.point, middle) > reach + radius) return false;
		return [-1, 1].some((sign) => {
			const first = offset(section, sign * (section.half + half));
			const last = offset(next, sign * (next.half + half));
			return (
				turn(start, end, first) * turn(start, end, last) < 0 &&
				turn(first, last, start) * turn(first, last, end) < 0
			);
		});
	});
}

function gather(head: Bridgehead, layout: WalkLayout): void {
	const { node, street, seat, tangent } = head;
	const { chosen, hubs, held, ends } = layout;
	const hub = hubs[node.index];
	const forward = new Vector2(...tangent);
	const back = forward.clone().negate();
	const half = chosen.get(street)?.half ?? hub.half;
	const ahead = dot(subtract(street.to.point, street.from.point), tangent) > 0;
	hub.point.set(...seat.point);
	const entry = hub.point.clone().addScaledVector(forward, margin.overlap);
	const mouth = { point: entry, half, axis: back };
	ends.set(endIndex(street, ahead ? street.to : street.from), { hub, mouth });
	hub.arms.push(
		{ point: entry, axis: forward, half },
		{ point: hub.point.clone().addScaledVector(back, margin.trim), axis: back, half }
	);
	const zone = forecourt(head);
	for (const stop of zone) held.add(stop);
	if (zone.has(street.from) && zone.has(street.to)) chosen.delete(street);
	const arrivals = [...zone].flatMap((stop) =>
		stop.links.filter((link) => link !== street && chosen.has(link)).map((link) => ({ link, stop }))
	);
	for (const { link, stop } of arrivals) {
		if (zone.has(across(link, stop))) chosen.delete(link);
		else redirect(head, layout, link, stop, half);
	}
}

function forecourt({ seat, node, street }: Bridgehead): Set<Junction> {
	const axis: Edge = [seat.point, node.point];
	const zone = new Set([node]);
	const nearby = (other: Junction) => {
		const along = MathUtils.clamp(parameter(other.point, axis), 0, 1);
		return !other.landing && distance(other.point, mix(...axis, along)) < margin.zone;
	};
	for (const current of zone) {
		const banks = current.links.filter((edge) => edge !== street && edge.rank === 'quay');
		for (const next of banks.map((edge) => across(edge, current)).filter(nearby)) zone.add(next);
	}
	return zone;
}

function redirect(
	head: Bridgehead,
	layout: WalkLayout,
	edge: Street,
	stop: Junction,
	width: number
): void {
	const { hubs, ends, held, chosen } = layout;
	const hub = hubs[head.node.index];
	const forward = new Vector2(...head.tangent);
	const lateral = new Vector2(-forward.y, forward.x);
	const origin = hub.point;
	const arrival = hubs[across(edge, stop).index].point.clone().sub(origin);
	if (arrival.length() < head.seat.half) {
		chosen.delete(edge);
		return;
	}
	if (arrival.dot(forward) <= 0) {
		ends.set(endIndex(edge, stop), { hub });
		return;
	}
	const half = chosen.get(edge)?.half ?? width;
	const reach = head.seat.half + half + margin.clearance;
	const shift = arrival.dot(lateral);
	const inland = -Math.sign(lateral.dot(new Vector2(...head.far).sub(origin)));
	const sign = Math.abs(shift) > 1e-3 ? Math.sign(shift) : inland;
	const point = origin.clone().addScaledVector(lateral, reach * sign);
	const [street, from] = straighten(layout, edge, stop, point);
	held.add(from);
	const heading = hubs[across(street, from).index].point.clone().sub(point);
	if (heading.lengthSq() < 1e-6 || heading.dot(point.clone().sub(origin)) <= 0) {
		ends.set(endIndex(street, from), { hub });
		return;
	}
	const mouth = { point, axis: heading.normalize(), half };
	hub.arms.push(mouth);
	ends.set(endIndex(street, from), { hub, mouth });
}

/** Follow a short quay until the arrival can turn through at most 45 degrees. */
function straighten(
	{ chosen, hubs }: WalkLayout,
	edge: Street,
	stop: Junction,
	point: Vector2
): [Street, Junction] {
	let link = edge;
	let node = stop;
	while (chosen.has(link)) {
		const next = across(link, node);
		const [onward, fork] = next.links.filter((street) => street !== link && chosen.has(street));
		if (!onward || fork || next.landing) break;
		const pivot = hubs[next.index].point;
		const heading = hubs[across(onward, next).index].point.clone().sub(pivot).normalize();
		if (pivot.clone().sub(point).normalize().dot(heading) >= Math.SQRT1_2) break;
		chosen.delete(link);
		node = next;
		link = onward;
	}
	return [link, node];
}

function detach(end?: Attachment): void {
	if (!end?.mouth) return;
	const index = end.hub.arms.indexOf(end.mouth);
	if (index >= 0) end.hub.arms.splice(index, 1);
}
