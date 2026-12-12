/** Compiles editable TypeScript and provides temporary module bindings for a single run. */

import typescript from 'typescript';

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

/** Transpiles one editor buffer, reporting the first syntax error before replacing the live scene. */
export function transpileTypeScript(source: string): string {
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
	return result.outputText;
}

/** Binds the run's frame callbacks before evaluation and revokes temporary URLs on every exit. */
export async function importScript(
	source: string,
	modules: PlaygroundModules
): Promise<ScriptModule> {
	const registry = nextRegistry++;
	const prelude = "import { requestAnimationFrame, cancelAnimationFrame } from 'city-frames';";
	const { code, urls } = rewriteImports(`${prelude}\n${source}`, registry, modules);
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
	source: string,
	registry: number,
	modules: PlaygroundModules
): { code: string; urls: string[] } {
	const file = typescript.createSourceFile('script.js', source, typescript.ScriptTarget.ESNext);
	const shims = new Map<string, string>();
	let code = source;
	for (const statement of [...file.statements].reverse()) {
		if (!typescript.isImportDeclaration(statement) && !typescript.isExportDeclaration(statement))
			continue;
		const specifier = statement.moduleSpecifier;
		if (!specifier || !typescript.isStringLiteral(specifier)) continue;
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
