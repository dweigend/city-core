/** Mounts the shared split-view layout and connects its editor, toolbar, and runner. */

import type { EditorView } from 'codemirror';
import type { CompiledScript } from './script-imports.ts';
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
	readonly script: string | CompiledScript;
	/** Editor tab label, defaulting to script.ts. */
	readonly filename?: string;
	/** Optional document title applied on mount. */
	readonly title?: string;
	/** Additional virtual imports available to the script. */
	readonly extraModules?: PlaygroundModules;
	/** Address of a demo gallery. Adds a link to the tab bar and a button beside the editor toggle. */
	readonly galleryHref?: string;
}

const debounceMs = 500;
const editorWidth = { min: 22, max: 75 };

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
	const runs = createDebouncedRun(runner, options.script, showError);
	const editor = lazyEditor(shell, runs, showError);
	bindSplitter(shell, pane, splitter);
	if (options.title !== undefined) document.title = options.title;
	requiredElement(shell, '.filename').textContent = options.filename ?? 'script.ts';
	if (options.galleryHref !== undefined) addGalleryLinks(shell, options.galleryHref);
	target.append(shell);
	const stopErrors = watchRuntimeErrors(showError);
	const stopLayout = bindToolbar(shell, pane, splitter, editor.open);
	void runs.run();
	return () => {
		stopLayout();
		stopErrors();
		runs.stop();
		editor.destroy();
		shell.remove();
	};
}

function lazyEditor(
	shell: HTMLElement,
	runs: ReturnType<typeof createDebouncedRun>,
	showError: (message: string) => void
) {
	let editor: EditorView | undefined;
	requiredElement(shell, '.run').onclick = () => void runs.run(editor);
	async function open() {
		if (editor) return;
		try {
			const { createCodeEditor } = await import('./code-editor.ts');
			if (!shell.isConnected || editor) return;
			const host = requiredElement(shell, '.editor-host');
			editor = createCodeEditor(host, runs.source, runs.run, runs.schedule);
		} catch (error) {
			if (shell.isConnected) showError(errorMessage(error));
		}
	}
	return { open, destroy: () => editor?.destroy() };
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

/** Keeps the gallery reachable while the editor is closed. */
function addGalleryLinks(shell: HTMLElement, href: string): void {
	const tabLink = Object.assign(document.createElement('a'), {
		href,
		className: 'gallery-link',
		textContent: '← Demos'
	});
	const button = Object.assign(document.createElement('a'), {
		href,
		className: 'toggle-btn gallery-btn',
		title: 'All demos',
		textContent: '▦'
	});
	button.setAttribute('aria-label', 'All demos');
	requiredElement(shell, '.tab-bar').prepend(tabLink);
	requiredElement(shell, '.viewport-pane').append(button);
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
	openEditor: () => Promise<void>
): () => void {
	const viewport = requiredElement(shell, '#viewport');
	let overlay = false;
	const toggle = requiredElement(shell, '.toggle-btn');
	function setEditorOpen(open: boolean): void {
		if (open) void openEditor();
		pane.hidden = !open;
		splitter.hidden = overlay || !open;
		viewport.inert = overlay && open;
		toggle.title = open ? 'Hide editor' : 'Show editor';
		toggle.setAttribute('aria-expanded', String(open));
	}

	requiredElement(shell, '.close').onclick = () => {
		setEditorOpen(false);
		toggle.focus();
	};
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
		const { min, max } = editorWidth;
		pane.style.setProperty('--editor-width', `${Math.min(max, Math.max(min, percent))}%`);
	};
	splitter.onlostpointercapture = () => shell.classList.remove('dragging');
}

/** Shows errors thrown after a successful start and clears them once frames draw again. */
function watchRuntimeErrors(show: (message: string | null) => void): () => void {
	const controller = new AbortController();
	const options = { signal: controller.signal };
	const onError = ({ error }: ErrorEvent) => {
		// Browser notices such as ResizeObserver loops carry no error object.
		if (error) show(errorMessage(error));
	};
	window.addEventListener('error', onError, options);
	window.addEventListener(frameRecovered, () => show(null), options);
	const onRejection = ({ reason }: PromiseRejectionEvent) => show(errorMessage(reason));
	window.addEventListener('unhandledrejection', onRejection, options);
	return () => controller.abort();
}

function createDebouncedRun(
	runner: PlaygroundRunner,
	script: PlaygroundOptions['script'],
	showError: (message: string | null) => void
) {
	const source = typeof script === 'string' ? script : script.source;
	let timer: ReturnType<typeof setTimeout>;

	async function run(editor?: EditorView): Promise<void> {
		clearTimeout(timer);
		showError(null);
		const text = editor?.state.doc.toString() ?? source;
		const error = await runner.run(text === source ? script : text);
		if (error !== null) showError(error);
	}

	function schedule(editor: EditorView): void {
		clearTimeout(timer);
		timer = setTimeout(() => void run(editor), debounceMs);
	}

	function stop(): void {
		clearTimeout(timer);
		runner.stop();
	}

	return { source, run, schedule, stop };
}
