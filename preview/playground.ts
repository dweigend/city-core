import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { basicSetup, EditorView } from 'codemirror';
import * as THREE from 'three';
import * as OrbitControlsMod from 'three/addons/controls/OrbitControls.js';
import * as GuiMod from 'three/addons/libs/lil-gui.module.min.js';
import * as StatsMod from 'three/addons/libs/stats.module.js';
import * as TSL from 'three/tsl';
import * as ThreeWebGPU from 'three/webgpu';
import ts from 'typescript';
import * as CityCore from '#lib';

type ModuleRecord = Record<string, unknown>;

const MODULES: Record<string, ModuleRecord> = {
	'city-core': CityCore as unknown as ModuleRecord,
	three: THREE as unknown as ModuleRecord,
	'three/webgpu': ThreeWebGPU as unknown as ModuleRecord,
	'three/tsl': TSL as unknown as ModuleRecord,
	'three/addons/controls/OrbitControls.js': OrbitControlsMod as unknown as ModuleRecord,
	'three/addons/libs/stats.module.js': StatsMod as unknown as ModuleRecord,
	'three/addons/libs/lil-gui.module.min.js': GuiMod as unknown as ModuleRecord
};

const REGISTRY_KEY = '__cityCorePlaygroundModules';
const VALID_IDENT = /^[A-Za-z_$][\w$]*$/;
const IMPORT_RE = /(\bfrom\s*)(['"])([^'"]+)\2/g;

const RAF_SHIM = `
var __rafs;
function requestAnimationFrame(cb) {
	if (!__rafs) __rafs = new Set();
	const id = globalThis.requestAnimationFrame((t) => { __rafs.delete(id); cb(t); });
	__rafs.add(id);
	return id;
}
function cancelAnimationFrame(id) {
	if (__rafs) __rafs.delete(id);
	globalThis.cancelAnimationFrame(id);
}
export function __hostCleanup() {
	if (!__rafs) return;
	for (const id of __rafs) globalThis.cancelAnimationFrame(id);
	__rafs.clear();
}
`;

let shimUrls: Record<string, string> | null = null;

function buildShimUrl(specifier: string, mod: ModuleRecord): string {
	const lines = [
		`const m = globalThis[${JSON.stringify(REGISTRY_KEY)}][${JSON.stringify(specifier)}];`
	];
	for (const key of Object.keys(mod)) {
		if (key === 'default' || key === '__esModule' || !VALID_IDENT.test(key)) continue;
		lines.push(`export const ${key} = m[${JSON.stringify(key)}];`);
	}
	if ('default' in mod) lines.push('export default m.default;');
	return URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/javascript' }));
}

function getShimUrls(): Record<string, string> {
	if (shimUrls) return shimUrls;
	(globalThis as Record<string, unknown>)[REGISTRY_KEY] = MODULES;
	shimUrls = {};
	for (const [specifier, mod] of Object.entries(MODULES)) {
		shimUrls[specifier] = buildShimUrl(specifier, mod);
	}
	return shimUrls;
}

function transpileTypeScript(code: string): string {
	const result = ts.transpileModule(code, {
		fileName: 'script.ts',
		reportDiagnostics: true,
		compilerOptions: {
			strict: true,
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.ESNext
		}
	});
	const error = result.diagnostics?.find((d) => d.category === ts.DiagnosticCategory.Error);
	if (error) {
		const msg = ts.flattenDiagnosticMessageText(error.messageText, '\n');
		throw new SyntaxError(msg);
	}
	return result.outputText;
}

function rewriteImports(code: string): string {
	const urls = getShimUrls();
	return code.replace(IMPORT_RE, (full, prefix: string, quote: string, spec: string) => {
		const mapped = urls[spec];
		return mapped ? `${prefix}${quote}${mapped}${quote}` : full;
	});
}

export function createCodeEditor(parent: HTMLElement, doc: string, onRun: () => void): EditorView {
	return new EditorView({
		doc,
		parent,
		extensions: [
			basicSetup,
			javascript({ typescript: true }),
			oneDark,
			EditorView.theme({
				'&': { height: '100%', fontSize: '13px' },
				'.cm-scroller': {
					overflow: 'auto',
					fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
				}
			}),
			EditorView.domEventHandlers({
				keydown(event) {
					if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
						event.preventDefault();
						onRun();
						return true;
					}
					return false;
				}
			})
		]
	});
}

export interface PlaygroundRunner {
	run(code: string): Promise<string | null>;
	stop(): void;
}

export function createPlaygroundRunner(container: HTMLElement): PlaygroundRunner {
	let activeCleanup: (() => Promise<void>) | null = null;
	let runToken = 0;

	function stop(): void {
		runToken += 1;
		if (activeCleanup) {
			void activeCleanup().catch(() => {
				/* ignore teardown errors */
			});
			activeCleanup = null;
		}
		container.replaceChildren();
	}

	async function run(code: string): Promise<string | null> {
		stop();
		const token = runToken;
		let url = '';
		try {
			const js = transpileTypeScript(code);
			const source = `${rewriteImports(js)}\n${RAF_SHIM}`;
			url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
			const mod = (await import(/* @vite-ignore */ url)) as {
				dispose?: () => void | Promise<void>;
				__hostCleanup?: () => void;
			};
			const cleanup = async () => {
				try {
					return mod.dispose?.();
				} finally {
					mod.__hostCleanup?.();
				}
			};
			if (token !== runToken) {
				await cleanup();
				return null;
			}
			activeCleanup = cleanup;
			return null;
		} catch (err) {
			if (token !== runToken) return null;
			container.replaceChildren();
			return err instanceof Error ? err.message : String(err);
		} finally {
			if (url) URL.revokeObjectURL(url);
		}
	}

	return { run, stop };
}
