/** Compiles and runs editable scene modules, including import and frame cleanup. */

import * as OrbitControls from 'three/addons/controls/OrbitControls.js';
import * as Gui from 'three/addons/libs/lil-gui.module.min.js';
import * as Stats from 'three/addons/libs/stats.module.js';
import * as TSL from 'three/tsl';
import * as ThreeWebGPU from 'three/webgpu';
import * as CityCore from '#lib';
import type * as CityTemplateModule from './city-template.ts';
import * as GrammarPanel from './grammar-panel.ts';
import {
	type CompiledScript,
	compileScript,
	importScript,
	type PlaygroundModules
} from './script-imports.ts';
import * as SkywaysHost from './skyways-host.ts';
import { type CityTemplateOptions, createCityTemplate, defaults } from './viewport-template.ts';

export type { PlaygroundModules };

export interface PlaygroundRunner {
	/** Queues a replacement and returns its error message or null on success or supersession. */
	run(script: string | CompiledScript): Promise<string | null>;
	/** Invalidates queued runs and schedules teardown after any in-flight import. */
	stop(): void;
}

const MODULES: PlaygroundModules = {
	'city-core': CityCore,
	'grammar-panel': GrammarPanel,
	'skyways-host': SkywaysHost,
	'three/webgpu': ThreeWebGPU,
	'three/tsl': TSL,
	'three/addons/controls/OrbitControls.js': OrbitControls,
	'three/addons/libs/stats.module.js': Stats,
	'three/addons/libs/lil-gui.module.min.js': Gui
};

/**
 * Runs one script at a time in the viewport. Syntax errors leave the last scene running.
 * Call stop when unmounting the container.
 */
export function createPlaygroundRunner(
	container: HTMLElement,
	extraModules?: PlaygroundModules
): PlaygroundRunner {
	let active: ReturnType<typeof createRun> | undefined;
	let pending: Promise<string | null> = Promise.resolve(null);
	let revision = 0;

	async function enqueue(source?: string | CompiledScript): Promise<string | null> {
		const token = ++revision;
		let script: CompiledScript | undefined;
		try {
			script = typeof source === 'string' ? await compileScript(source) : source;
		} catch (error) {
			return token === revision ? errorMessage(error) : null;
		}
		if (token !== revision) return null;
		pending = pending.then(async () => {
			// A superseded script keeps the last scene; only `stop()` queues no script.
			if (script && token !== revision) return null;
			await active?.cleanup();
			active = undefined;
			if (token !== revision || !script) return null;
			active = createRun(container, { ...MODULES, ...extraModules });
			try {
				await active.evaluate(script);
				return null;
			} catch (error) {
				await active.cleanup();
				active = undefined;
				return token === revision ? errorMessage(error) : null;
			}
		});
		return pending;
	}
	return { run: enqueue, stop: () => void enqueue() };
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

	async function evaluate(code: CompiledScript): Promise<void> {
		if (!modules.three && code.imports.some(({ name }) => name === 'three')) {
			modules = { ...modules, three: await import('three') };
		}
		const template = { createCityTemplate: mount, defaults } satisfies typeof CityTemplateModule;
		const script = await importScript(code, {
			'city-template': template,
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
		container.replaceChildren();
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
