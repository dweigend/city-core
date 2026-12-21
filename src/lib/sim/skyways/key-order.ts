/** Orders stable keys the same way for every host language, so plans stay deterministic (A6). */

/** Compares two stable keys. The fixed collation keeps ties independent of the browser locale. */
export const compareKeys = new Intl.Collator('en').compare;
