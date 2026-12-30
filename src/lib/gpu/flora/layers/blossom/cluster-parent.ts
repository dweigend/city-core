/** Attachment of blossoms: the very curves that the stems, twigs and cushions are drawn from (A5). */

import { float, select, uint, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { SPECIES_CATALOG } from '../../../../sim/flora/contracts/species-catalog.ts';
import type { BlossomHost } from '../../../../sim/flora/growers/blossom/blossom-types.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { sampleVine, type VineRows } from '../climbing/vine-sample.ts';
import type { DeckRows } from '../deck/deck-layer.ts';
import { cushionPose } from '../deck/sedum-material.ts';
import { sampleShrub } from '../deck/shrub-sample.ts';
import { type StrandRows, sampleStrand } from '../hanging/strand-sample.ts';
import { type BranchRows, sampleBranch } from '../tree/branch-sample.ts';

type Scalar = Node<'float'>;

/** Buffers of the plants that carry blossoms. Their layers own them. */
export interface BlossomParents {
	readonly climbing: VineRows;
	readonly hanging: StrandRows;
	readonly deck: DeckRows;
	readonly tree: BranchRows;
}

/** Live attachment point and growth of the carrying plant in [0, 1]. */
export interface ClusterParent {
	readonly pos: Node<'vec3'>;
	readonly growth: Scalar;
}

/** Address of a cluster on its plant. */
interface ClusterSeat {
	readonly host: Node<'uint'>;
	/** Curve station in [0, 1]. */
	readonly station: Scalar;
	readonly species: Scalar;
}

/** Samples the parent of one cluster. Every material binds only the buffers of its own host. */
export function sampleParent(
	kind: BlossomHost,
	parents: BlossomParents,
	uniforms: FloraUniforms,
	seat: ClusterSeat
): ClusterParent {
	const { growth } = uniforms;
	const { host, station } = seat;
	if (kind === 'climbing') {
		const frame = sampleVine(parents.climbing, uniforms, host, station);
		return { pos: frame.pos, growth: frame.localGrowth };
	}
	if (kind === 'tree') {
		const frame = sampleBranch(parents.tree, growth.trees, host, station);
		return { pos: frame.pos, growth: frame.localGrowth };
	}
	if (kind === 'hanging') {
		const share = station.mul(growth.hanging);
		return { pos: sampleStrand(parents.hanging, host, share).pos, growth: growth.hanging };
	}
	return sampleDeck(parents.deck, growth.decks, seat);
}

/** Sedum sits on the top of its cushion, everything else on a shrub stem. */
function sampleDeck(
	deck: DeckRows,
	growth: Scalar,
	{ host, station, species }: ClusterSeat
): ClusterParent {
	const isCushion = species.sub(SPECIES_CATALOG.sedum.index).abs().lessThan(0.5);
	const stem = sampleShrub(deck, growth, select(isCushion, uint(0), host), station);
	const cushion = select(isCushion, host, uint(0)).toVar();
	const bend = deck.motion.read(cushion.add(deck.firstCushion)).toVar();
	const mat = cushionPose(deck.cushions, cushion, bend, growth);
	return {
		pos: select(isCushion, mat.place(vec3(0, float(1), 0)), stem.pos),
		growth: select(isCushion, mat.growth, stem.localGrowth)
	};
}
