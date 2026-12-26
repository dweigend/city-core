/** Relief programs of the analytic view. Each field compiles into its own material on demand. */

import type { AnalyticField } from '../../../sim/grammars/brutalist/core/analytic-spec.ts';
import { createFilletRelief } from './analytic-fillet.ts';
import { createMengerRelief } from './analytic-menger.ts';
import type { ReliefBuilder } from './analytic-relief.ts';
import { createTwistRelief } from './analytic-twist.ts';

/** Program builders by the public `analyticField` name; every entry is one pipeline. */
export const RELIEF_BUILDERS: Readonly<Record<AnalyticField, ReliefBuilder>> = {
	fillet: createFilletRelief,
	menger: createMengerRelief,
	twist: createTwistRelief
};
