/** Mounts the shared split-view layout and connects its editor, toolbar, and runner. */

import type { EditorView } from 'codemirror';
import { createCodeEditor } from './code-editor.ts';
import {
	createPlaygroundRunner,
	errorMessage,
	type PlaygroundModules,
	type PlaygroundRunner
} from './script-runner.ts';
import { frameRecovered, watchMobileLayout } from './viewport-template.ts';
import './playground-shell.css';

export interface PlaygroundOptions {
	/** Initial TypeScript source, run immediately after mounting. */
	readonly script: string;
	/** Editor tab label, defaulting to script.ts. */
	readonly filename?: string;
	/** Optional document title applied on mount. */
	readonly title?: string;
	/** Additional virtual imports available to the script. */
	readonly extraModules?: PlaygroundModules;
}

const defaults = {
	debounceMs: 500,
	editorWidth: { min: 22, max: 75 }
} as const;

/** Appends the editor and viewport to target. The returned function stops runs and removes both. */
export function mountPlaygroundShell(target: HTMLElement, options: PlaygroundOptions): () => void {
	const shell = createLayout();
	const pane = requiredElement(shell, '.editor-pane');
	const splitter = requiredElement(shell, '.splitter');
	const errorBar = requiredElement(shell, '.error-bar');
	const runner = createPlaygroundRunner(requiredElement(shell, '#viewport'), options.extraModules);
	const showError = (message: string | null) => {
		errorBar.textContent = message;
		errorBar.hidden = message === null;
	};
	const { run, scheduleRun, cancelRun } = createDebouncedRun(runner, showError);
	const stopErrors = watchRuntimeErrors(showError);

	bindSplitter(shell, pane, splitter);
	if (options.title !== undefined) document.title = options.title;
	target.append(shell);

	const editor = createCodeEditor(
		requiredElement(shell, '.editor-host'),
		options.script,
		run,
		scheduleRun
	);
	const filename = options.filename ?? 'script.ts';
	const stopLayout = bindToolbar(shell, pane, splitter, filename, () => void run(editor));
	void run(editor);
	return () => {
		stopLayout();
		stopErrors();
		cancelRun();
		runner.stop();
		editor.destroy();
		shell.remove();
	};
}

function createLayout(): HTMLElement {
	const shell = document.createElement('main');
	shell.className = 'playground-shell';
	shell.innerHTML = `
		<section class="editor-pane" id="playground-editor">
			<header class="tab-bar">
				<div class="tab"><span class="file-badge">TS</span><span class="filename"></span></div>
				<div class="actions">
					<button type="button" class="icon-btn run" title="Run (Ctrl/⌘+Enter)"
						aria-label="Run script">↻</button>
					<button type="button" class="icon-btn close" title="Close editor"
						aria-label="Close editor">×</button>
				</div>
			</header>
			<div class="editor-host"></div>
		</section>
		<hr class="splitter" aria-orientation="vertical">
		<section class="viewport-pane" aria-label="Live WebGPU viewport">
			<div id="viewport" class="viewport"></div>
			<button type="button" class="toggle-btn" aria-controls="playground-editor"
				aria-label="Toggle code editor">&lt;/&gt;</button>
		</section>
		<div class="error-bar" role="alert" hidden></div>`;
	return shell;
}

function requiredElement(shell: HTMLElement, selector: string): HTMLElement {
	const element = shell.querySelector<HTMLElement>(selector);
	if (!element) throw new Error(`Missing playground element ${selector}`);
	return element;
}

function bindToolbar(
	shell: HTMLElement,
	pane: HTMLElement,
	splitter: HTMLElement,
	filename: string,
	onRun: () => void
): () => void {
	const viewport = requiredElement(shell, '#viewport');
	let overlay = false;
	const toggle = requiredElement(shell, '.toggle-btn');
	function setEditorOpen(open: boolean): void {
		pane.hidden = !open;
		splitter.hidden = overlay || !open;
		viewport.inert = overlay && open;
		toggle.title = open ? 'Hide editor' : 'Show editor';
		toggle.setAttribute('aria-expanded', String(open));
	}

	requiredElement(shell, '.filename').textContent = filename;
	requiredElement(shell, '.close').onclick = () => {
		setEditorOpen(false);
		toggle.focus();
	};
	requiredElement(shell, '.run').onclick = onRun;
	toggle.onclick = () => setEditorOpen(pane.hidden === true);
	return watchMobileLayout((mobile) => {
		overlay = mobile;
		setEditorOpen(!mobile);
	});
}

function bindSplitter(shell: HTMLElement, pane: HTMLElement, splitter: HTMLElement): void {
	splitter.onpointerdown = (event) => {
		splitter.setPointerCapture(event.pointerId);
		shell.classList.add('dragging');
	};
	splitter.onpointermove = (event) => {
		if (!splitter.hasPointerCapture(event.pointerId)) return;
		const { left, width } = shell.getBoundingClientRect();
		const percent = ((event.clientX - left) / width) * 100;
		const { min, max } = defaults.editorWidth;
		pane.style.setProperty('--editor-width', `${Math.min(max, Math.max(min, percent))}%`);
	};
	splitter.onlostpointercapture = () => shell.classList.remove('dragging');
}

/** Shows errors thrown after a successful start and clears them once frames draw again. */
function watchRuntimeErrors(show: (message: string | null) => void): () => void {
	const onError = ({ error }: ErrorEvent) => {
		// Browser notices such as ResizeObserver loops carry no error object.
		if (error) show(errorMessage(error));
	};
	const onRejection = ({ reason }: PromiseRejectionEvent) => show(errorMessage(reason));
	const onRecovery = () => show(null);
	window.addEventListener('error', onError);
	window.addEventListener(frameRecovered, onRecovery);
	window.addEventListener('unhandledrejection', onRejection);
	return () => {
		window.removeEventListener('error', onError);
		window.removeEventListener(frameRecovered, onRecovery);
		window.removeEventListener('unhandledrejection', onRejection);
	};
}

function createDebouncedRun(runner: PlaygroundRunner, showError: (message: string | null) => void) {
	let timer: ReturnType<typeof setTimeout>;
	let revision = 0;

	async function run(editor: EditorView): Promise<void> {
		clearTimeout(timer);
		const current = ++revision;
		const error = await runner.run(editor.state.doc.toString());
		if (current === revision) showError(error);
	}

	function scheduleRun(editor: EditorView): void {
		clearTimeout(timer);
		timer = setTimeout(() => void run(editor), defaults.debounceMs);
	}

	function cancelRun(): void {
		clearTimeout(timer);
		revision += 1;
	}

	return { run, scheduleRun, cancelRun };
}
