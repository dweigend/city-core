/** Maps planting amounts to growth densities that the wall growers share. */

/** Amounts up to this value leave a layer empty. */
export const MIN_AMOUNT = 0.001;
/** Bends the amount so that the default leaves windows readable while 1 covers the facade. */
const LUSHNESS = 2.7;

/** Lushness in [0, 1] of climbing and hanging plants for an amount in [0, 1]. */
export function lushness(amount: number): number {
	return amount ** LUSHNESS;
}
