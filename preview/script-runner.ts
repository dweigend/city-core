/** Compiles and runs editable scene modules, including import and frame cleanup. */

import * as THREE from 'three';
import * as OrbitControls from 'three/addons/controls/OrbitControls.js';
import * as Gui from 'three/addons/libs/lil-gui.module.min.js';
import * as Stats from 'three/addons/libs/stats.module.js';
import * as TSL from 'three/tsl';
import * as ThreeWebGPU from 'three/webgpu';
import * as CityCore from '#lib';
import * as GrammarPanel from './grammar-panel.ts';
import { importScript, type PlaygroundModules, transpileTypeScript } from './script-imports.ts';
import { type CityTemplateOptions, createCityTemplate, defaults } from './viewport-template.ts';

export type { PlaygroundModules };

export interface PlaygroundRunner {
	/** Queues a replacement and returns its error message or null on success or supersession. */
	run(code: string): Promise<string | null>;
	/** Invalidates queued runs and schedules teardown after any in-flight import. */
	stop(): void;
}

const MODULES: PlaygroundModules = {
	'city-core': CityCore,
	'grammar-panel': GrammarPanel,
	three: THREE,
	'three/webgpu': ThreeWebGPU,
	'three/tsl': TSL,
	'three/addons/controls/OrbitControls.js': OrbitControls,
	'three/addons/libs/stats.module.js': Stats,
	'three/addons/libs/lil-gui.module.min.js': Gui
};

/** Runs one script at a time in the viewport container. Call stop when unmounting it. */
export function createPlaygroundRunner(
	container: HTMLElement,
	extraModules?: PlaygroundModules
): PlaygroundRunner {
	const modules = { ...MODULES, ...extraModules };
	let active: ReturnType<typeof createRun> | undefined;
	let pending: Promise<string | null> = Promise.resolve(null);
	let revision = 0;

	function enqueue(code?: string): Promise<string | null> {
		const token = ++revision;
		pending = pending.then(async () => {
			await active?.cleanup();
			active = undefined;
			container.replaceChildren();
			if (token !== revision || code === undefined) return null;
			active = createRun(container, modules);
			try {
				await active.evaluate(code);
				return null;
			} catch (error) {
				await active.cleanup();
				active = undefined;
				container.replaceChildren();
				return token === revision ? errorMessage(error) : null;
			}
		});
		return pending;
	}

	async function run(source: string): Promise<string | null> {
		try {
			return enqueue(transpileTypeScript(source));
		} catch (error) {
			return errorMessage(error);
		}
	}

	return { run, stop: () => void enqueue() };
}

function createRun(container: HTMLElement, modules: PlaygroundModules) {
	const frames = trackFrames();
	const templates = new Set<() => Promise<void>>();
	let dispose: (() => void | Promise<void>) | undefined;

	async function mount(options: CityTemplateOptions = {}) {
		const template = await createCityTemplate({ container, ...options });
		templates.add(template.dispose);
		return template;
	}

	async function evaluate(code: string): Promise<void> {
		const script = await importScript(code, {
			'city-template': { createCityTemplate: mount, defaults },
			...modules,
			'city-frames': frames.bindings
		});
		dispose = script.dispose;
	}

	async function cleanup(): Promise<void> {
		frames.cancelAll();
		// An import can fail after mounting a template but before exporting its disposer.
		await release(dispose);
		for (const teardown of templates) await release(teardown);
		frames.cancelAll();
	}

	return { evaluate, cleanup };
}

function trackFrames() {
	const pending = new Set<number>();

	function request(callback: FrameRequestCallback): number {
		const frame = requestAnimationFrame((time) => {
			pending.delete(frame);
			callback(time);
		});
		pending.add(frame);
		return frame;
	}

	function cancel(frame: number): void {
		pending.delete(frame);
		cancelAnimationFrame(frame);
	}

	function cancelAll(): void {
		for (const frame of pending) cancelAnimationFrame(frame);
		pending.clear();
	}

	return { bindings: { requestAnimationFrame: request, cancelAnimationFrame: cancel }, cancelAll };
}

async function release(dispose?: () => void | Promise<void>): Promise<void> {
	try {
		await dispose?.();
	} catch {
		// A broken user disposer must not prevent the next run from acquiring the viewport.
	}
}

/** Text shown to the user for any thrown value. */
export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
