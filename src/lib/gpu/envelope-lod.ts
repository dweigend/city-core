/** Live camera LOD thresholds of instanced `EnvelopeSet` draws (A8): validated on every write. */

/** Distance tiers of `renderer.envelopeStyle.lod`; distances are camera to sphere center. */
export interface EnvelopeLodStyle {
	/** Pick tiers by camera distance; `false` draws every visible house at full relief (LOD 0). */
	enabled: boolean;
	/** Below this distance in meters a house uses full relief (LOD 0); `0 <= near <= mid`. */
	near: number;
	/** Below this distance in meters a house uses reduced relief (LOD 1); beyond it flat cells. */
	mid: number;
	/** Most nearest visible houses that may use LOD 0 or 1; the rest use LOD 2. Integer `>= 0`. */
	budget: number;
}

/** Startup thresholds tuned for 1,000 perimeter-block houses at 60 FPS. */
export const lodDefaults: Readonly<EnvelopeLodStyle> = Object.freeze({
	enabled: true,
	near: 45,
	mid: 135,
	budget: 140
});

/** Validating LOD settings; an invalid, non-finite or inverted assignment throws `RangeError`. */
export class EnvelopeLodSettings implements EnvelopeLodStyle {
	private readonly values: EnvelopeLodStyle = { ...lodDefaults };
	get enabled(): boolean {
		return this.values.enabled;
	}
	set enabled(value: boolean) {
		if (typeof value !== 'boolean') throw new RangeError('lod.enabled must be a boolean');
		this.commit({ enabled: value });
	}
	get near(): number {
		return this.values.near;
	}
	set near(value: number) {
		this.commit({ near: checkedDistance('near', value) });
	}
	get mid(): number {
		return this.values.mid;
	}
	set mid(value: number) {
		this.commit({ mid: checkedDistance('mid', value) });
	}
	get budget(): number {
		return this.values.budget;
	}
	set budget(value: number) {
		if (!Number.isInteger(value) || value < 0) {
			throw new RangeError(`lod.budget must be a non-negative integer, got ${String(value)}`);
		}
		this.commit({ budget: value });
	}

	private commit(patch: Partial<EnvelopeLodStyle>): void {
		const next = { ...this.values, ...patch };
		if (next.near > next.mid) {
			throw new RangeError(`lod.near (${next.near}) must not exceed lod.mid (${next.mid})`);
		}
		Object.assign(this.values, next);
	}
}

function checkedDistance(key: string, value: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
		throw new RangeError(`lod.${key} must be a finite non-negative distance, got ${String(value)}`);
	}
	return value;
}
