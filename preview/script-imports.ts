/** Compiles editable TypeScript and provides temporary module bindings for a single run. */

/** Editable source and runnable JavaScript with module specifiers in reverse source order. */
export interface CompiledScript {
	/** Original TypeScript displayed by CodeMirror. */
	readonly source: string;
	/** Transpiled module including the frame bindings. */
	readonly code: string;
	/** Offsets in code, including the quotes of each static import or re-export. */
	readonly imports: readonly {
		readonly name: string;
		readonly start: number;
		readonly end: number;
	}[];
}

type PlaygroundModule = Readonly<Record<string, unknown>>;
/** Virtual import specifiers mapped to their named and default exports. */
export type PlaygroundModules = Readonly<Record<string, PlaygroundModule>>;

interface ScriptModule {
	/** Optional teardown exported by a successfully evaluated script. */
	readonly dispose?: () => void | Promise<void>;
}

const REGISTRY_KEY = '__cityCorePlaygroundModules';
const VALID_IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const registries = new Map<number, PlaygroundModules>();
let nextRegistry = 0;

/**
 * Runs in Vite for built-in scenes and in the browser only for edits and raw experiment scripts.
 * Parse the emitted JavaScript so type-only imports are already gone.
 */
export async function compileScript(source: string): Promise<CompiledScript> {
	const { default: typescript } = await import('typescript');
	const result = typescript.transpileModule(source, {
		fileName: 'script.ts',
		reportDiagnostics: true,
		compilerOptions: {
			strict: true,
			target: typescript.ScriptTarget.ES2022,
			module: typescript.ModuleKind.ESNext
		}
	});
	const error = result.diagnostics?.find(
		(diagnostic) => diagnostic.category === typescript.DiagnosticCategory.Error
	);
	if (error)
		throw new SyntaxError(typescript.flattenDiagnosticMessageText(error.messageText, '\n'));
	const prelude = "import { requestAnimationFrame, cancelAnimationFrame } from 'city-frames';";
	const code = `${prelude}\n${result.outputText}`;
	const file = typescript.createSourceFile('script.js', code, typescript.ScriptTarget.ESNext);
	const imports = [];
	for (const statement of file.statements) {
		if (!typescript.isImportDeclaration(statement) && !typescript.isExportDeclaration(statement))
			continue;
		const specifier = statement.moduleSpecifier;
		if (!specifier || !typescript.isStringLiteral(specifier)) continue;
		imports.push({ name: specifier.text, start: specifier.getStart(file), end: specifier.end });
	}
	return { source, code, imports: imports.reverse() };
}

/** Binds the run's frame callbacks before evaluation and revokes temporary URLs on every exit. */
export async function importScript(
	script: CompiledScript,
	modules: PlaygroundModules
): Promise<ScriptModule> {
	const registry = nextRegistry++;
	const { code, urls } = rewriteImports(script, registry, modules);
	Object.assign(globalThis, { [REGISTRY_KEY]: registries });
	registries.set(registry, modules);
	try {
		const url = moduleUrl(code);
		urls.push(url);
		return await import(/* @vite-ignore */ url);
	} finally {
		registries.delete(registry);
		for (const url of urls) URL.revokeObjectURL(url);
	}
}

function rewriteImports(
	script: CompiledScript,
	registry: number,
	modules: PlaygroundModules
): { code: string; urls: string[] } {
	const shims = new Map<string, string>();
	let code = script.code;
	for (const { name, start, end } of script.imports) {
		if (!Object.hasOwn(modules, name)) continue;
		const url = shims.get(name) ?? buildShimUrl(registry, name, modules[name]);
		shims.set(name, url);
		code = code.slice(0, start) + JSON.stringify(url) + code.slice(end);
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
