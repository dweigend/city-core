/** Publishes frame measurements of the active renderer on `window` for browser automation. */

import type { CityRenderer } from '#lib';

/** Samples in milliseconds, one per submitted frame. */
export interface GpuCaptureSamples {
	/** Intervals between consecutive submitted frames. */
	readonly frames: readonly number[];
	/** CPU time spent synchronizing and submitting each frame. */
	readonly cpu: readonly number[];
}

/**
 * Sets `gpuLabInfo`, `gpuLabStart()` and `gpuLabStop()` on `window`. Sampling runs only between
 * start and stop. The returned function stops it and removes the hooks unless a newer run set them.
 */
export function publishGpuCapture(renderer: CityRenderer): () => void {
	const { start, stop } = createSampler(renderer);
	const hooks = {
		gpuLabInfo: { api: renderer.backend, renderer: adapterInfo(renderer) },
		gpuLabStart: start,
		gpuLabStop: stop
	};
	Object.assign(window, hooks);
	return () => {
		stop();
		for (const [key, value] of Object.entries(hooks)) {
			if (Reflect.get(window, key) === value) Reflect.deleteProperty(window, key);
		}
	};
}

/** Detects submitted frames by the fresh stats snapshot each of them leaves on the renderer. */
function createSampler(renderer: CityRenderer) {
	let request = 0;
	let samples = { frames: [] as number[], cpu: [] as number[] };
	let previous = renderer.stats;
	let last = 0;
	function sample(now: number): void {
		const { stats } = renderer;
		if (previous !== stats) {
			if (last) samples.frames.push(now - last);
			samples.cpu.push(stats.frameMs);
			last = now;
			previous = stats;
		}
		request = requestAnimationFrame(sample);
	}
	function start(): void {
		cancelAnimationFrame(request);
		samples = { frames: [], cpu: [] };
		previous = renderer.stats;
		last = 0;
		request = requestAnimationFrame(sample);
	}
	function stop(): GpuCaptureSamples {
		cancelAnimationFrame(request);
		return samples;
	}
	return { start, stop };
}

/** Copies the adapter's own fields, which `JSON.stringify()` skips. Undefined without WebGPU. */
function adapterInfo(renderer: CityRenderer) {
	const info = Reflect.get(renderer.renderer.backend, 'device')?.adapterInfo;
	if (!info) return undefined;
	const { vendor, architecture, device, description, isFallbackAdapter } = info;
	return { vendor, architecture, device, description, isFallbackAdapter };
}
