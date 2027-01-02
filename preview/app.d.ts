/** Preview application types and the Vite loader for editable scenes. */

declare namespace App {}

declare module '*.ts?playground' {
	const script: import('./script-imports.ts').CompiledScript;
	export default script;
}

declare module '*.txt?playground' {
	const script: import('./script-imports.ts').CompiledScript;
	export default script;
}
