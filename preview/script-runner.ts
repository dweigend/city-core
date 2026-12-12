// Compiles and runs editable scene modules, including import and frame cleanup.

import * as THREE from 'three';
import * as OrbitControls from 'three/addons/controls/OrbitControls.js';
import * as Gui from 'three/addons/libs/lil-gui.module.min.js';
import * as Stats from 'three/addons/libs/stats.module.js';
import * as TSL from 'three/tsl';
import * as ThreeWebGPU from 'three/webgpu';
import ts from 'typescript';
import * as CityCore from '#lib';
import * as CityTemplate from './viewport-template.ts';

type PlaygroundModule = Readonly<Record<string, unknown>>;
export type PlaygroundModules = Readonly<Record<string, PlaygroundModule>>;

export interface PlaygroundRunner {
	run(code: string): Promise<string | null>;
	stop(): void;
}

interface ScriptModule {
	dispose?: () => void | Promise<void>;
	__hostCleanup?: () => void;
}

const MODULES: PlaygroundModules = {
	'city-core': CityCore,
	'city-template': CityTemplate,
	three: THREE,
	'three/webgpu': ThreeWebGPU,
	'three/tsl': TSL,
	'three/addons/controls/OrbitControls.js': OrbitControls,
	'three/addons/libs/stats.module.js': Stats,
	'three/addons/libs/lil-gui.module.min.js': Gui
};

const REGISTRY_KEY = '__cityCorePlaygroundModules';
const VALID_IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const registries = new Map<number, PlaygroundModules>();
let nextRegistry = 0;

const RAF_SHIM = `
var __playgroundFrames;
function requestAnimationFrame(callback) {
	if (!__playgroundFrames) __playgroundFrames = new Set();
	const frame = globalThis.requestAnimationFrame((timestamp) => {
		__playgroundFrames.delete(frame);
		callback(timestamp);
	});
	__playgroundFrames.add(frame);
	return frame;
}
function cancelAnimationFrame(frame) {
	__playgroundFrames?.delete(frame);
	globalThis.cancelAnimationFrame(frame);
}
export function __hostCleanup() {
	if (!__playgroundFrames) return;
	for (const frame of __playgroundFrames) globalThis.cancelAnimationFrame(frame);
	__playgroundFrames.clear();
}
`;

export function createPlaygroundRunner(
	container: HTMLElement,
	extraModules?: PlaygroundModules
): PlaygroundRunner {
	const modules = { ...MODULES, ...extraModules };
	let activeCleanup: (() => Promise<void>) | undefined;
	let pending: Promise<string | null> = Promise.resolve(null);
	let runToken = 0;

	function stop(): void {
		runToken += 1;
		void activeCleanup?.().catch(() => {
			// Teardown errors must leave the runner available for the next edit.
		});
		activeCleanup = undefined;
		container.replaceChildren();
	}

	async function evaluate(code: string, token: number): Promise<string | null> {
		if (token !== runToken) return null;
		try {
			const cleanup = cleanupFor(await importScript(code, modules));
			if (token !== runToken) {
				await cleanup();
				return null;
			}
			activeCleanup = cleanup;
			return null;
		} catch (error) {
			if (token !== runToken) return null;
			container.replaceChildren();
			return errorMessage(error);
		}
	}

	async function run(source: string): Promise<string | null> {
		let code: string;
		try {
			code = transpileTypeScript(source);
		} catch (error) {
			return errorMessage(error);
		}
		stop();
		const token = runToken;
		// Scripts can await renderer initialization while holding the viewport.
		pending = pending.then(() => evaluate(code, token));
		return pending;
	}

	return { run, stop };
}

function transpileTypeScript(source: string): string {
	const result = ts.transpileModule(source, {
		fileName: 'script.ts',
		reportDiagnostics: true,
		compilerOptions: {
			strict: true,
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.ESNext
		}
	});
	const error = result.diagnostics?.find(
		(diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error
	);
	if (error) throw new SyntaxError(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
	return result.outputText;
}

async function importScript(source: string, modules: PlaygroundModules): Promise<ScriptModule> {
	const registry = nextRegistry++;
	const { code, urls } = rewriteImports(source, registry, modules);
	(globalThis as Record<string, unknown>)[REGISTRY_KEY] = registries;
	registries.set(registry, modules);
	try {
		const url = moduleUrl(`${code}\n${RAF_SHIM}`);
		urls.push(url);
		return (await import(/* @vite-ignore */ url)) as ScriptModule;
	} finally {
		registries.delete(registry);
		for (const url of urls) URL.revokeObjectURL(url);
	}
}

function cleanupFor(script: ScriptModule): () => Promise<void> {
	return async () => {
		try {
			await script.dispose?.();
		} finally {
			script.__hostCleanup?.();
		}
	};
}

function rewriteImports(
	source: string,
	registry: number,
	modules: PlaygroundModules
): { code: string; urls: string[] } {
	const file = ts.createSourceFile('script.js', source, ts.ScriptTarget.ESNext);
	const shims = new Map<string, string>();
	let code = source;
	for (const statement of [...file.statements].reverse()) {
		if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
		const specifier = statement.moduleSpecifier;
		if (!specifier || !ts.isStringLiteral(specifier)) continue;
		const name = specifier.text;
		if (!Object.hasOwn(modules, name)) continue;
		const url = shims.get(name) ?? buildShimUrl(registry, name, modules[name]);
		shims.set(name, url);
		code =
			code.slice(0, specifier.getStart(file)) + JSON.stringify(url) + code.slice(specifier.end);
	}
	return { code, urls: [...shims.values()] };
}

function buildShimUrl(registry: number, specifier: string, exports: PlaygroundModule): string {
	const registryKey = JSON.stringify(REGISTRY_KEY);
	const moduleKey = JSON.stringify(specifier);
	const bindings = [
		`const moduleExports = globalThis[${registryKey}].get(${registry})[${moduleKey}];`
	];
	for (const key of Object.keys(exports)) {
		if (key === 'default' || key === '__esModule' || !VALID_IDENTIFIER.test(key)) continue;
		bindings.push(`export const ${key} = moduleExports[${JSON.stringify(key)}];`);
	}
	if ('default' in exports) bindings.push('export default moduleExports.default;');
	return moduleUrl(bindings.join('\n'));
}

function moduleUrl(source: string): string {
	return URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
