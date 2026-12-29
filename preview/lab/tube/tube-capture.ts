/** Browser measurements from the active Tube renderer. Only submitted frames contribute samples. */

import { InstancedMesh, Mesh } from 'three/webgpu';
import type { CityRenderer } from '#lib';

/** Expose the actual device and sampling hooks until the editor run ends. */
export function capture(renderer: CityRenderer): () => void {
	let request = 0;
	let frames: number[] = [];
	let cpu: number[] = [];
	let previous = renderer.stats;
	let last = 0;
	function sample(now: number) {
		const stats = renderer.stats;
		if (previous !== stats) {
			if (last) frames.push(now - last);
			last = now;
			cpu.push(stats.frameMs);
			previous = stats;
		}
		request = requestAnimationFrame(sample);
	}
	function gpuLabStart() {
		cancelAnimationFrame(request);
		frames = [];
		cpu = [];
		last = 0;
		request = requestAnimationFrame(sample);
	}
	function gpuLabStop() {
		cancelAnimationFrame(request);
		return { frames, cpu };
	}
	Object.assign(window, {
		gpuLabInfo: { api: renderer.backend, renderer: adapterInfo(renderer) },
		gpuLabStart,
		gpuLabStop
	});
	return () => {
		gpuLabStop();
		for (const key of ['gpuLabInfo', 'gpuLabStart', 'gpuLabStop'])
			Reflect.deleteProperty(window, key);
	};
}

function adapterInfo(renderer: CityRenderer) {
	const info = Reflect.get(renderer.renderer.backend, 'device')?.adapterInfo;
	return (
		info && {
			vendor: info.vendor,
			architecture: info.architecture,
			device: info.device,
			description: info.description,
			isFallbackAdapter: info.isFallbackAdapter
		}
	);
}

/** Count visible facade triangles from active draw ranges, excluding plinths and shadow proxies. */
export function triangles(renderer: CityRenderer): number {
	let count = 0;
	renderer.threeScene.traverseVisible((mesh) => {
		if (!(mesh instanceof Mesh) || !mesh.layers.isEnabled(0)) return;
		if (!mesh.material.userData.tubeView) return;
		const instances = mesh instanceof InstancedMesh ? mesh.count : 1;
		count += (instances * mesh.geometry.drawRange.count) / 3;
	});
	return count;
}
