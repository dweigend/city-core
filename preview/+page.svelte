<script lang="ts">
	import type { EditorView } from 'codemirror';
	import { onMount } from 'svelte';
	import DEFAULT_SCRIPT from './default-script.txt?raw';
	import { createCodeEditor, createPlaygroundRunner, type PlaygroundRunner } from './playground.ts';

	let editorOpen = $state(true);
	let splitPercent = $state(48);
	let dragging = $state(false);
	let errorMessage = $state<string | null>(null);

	let editorHost: HTMLDivElement;
	let viewportHost: HTMLDivElement;
	let editorView: EditorView | null = null;
	let runner: PlaygroundRunner | null = null;

	async function runEditorScript() {
		if (!runner || !editorView) return;
		errorMessage = await runner.run(editorView.state.doc.toString());
	}

	function startDrag(event: PointerEvent) {
		dragging = true;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function onDrag(event: PointerEvent) {
		if (!dragging) return;
		splitPercent = Math.min(75, Math.max(22, (event.clientX / window.innerWidth) * 100));
	}

	onMount(() => {
		runner = createPlaygroundRunner(viewportHost);
		editorView = createCodeEditor(editorHost, DEFAULT_SCRIPT, () => void runEditorScript());
		void runEditorScript();
		return () => {
			runner?.stop();
			editorView?.destroy();
		};
	});
</script>

<svelte:head>
	<title>city-core playground</title>
</svelte:head>

<main class="shell" class:dragging>
	<section class="editor-pane" class:hidden={!editorOpen} style:width="{splitPercent}%">
		<header class="tab-bar">
			<div class="tab"><span class="file-badge">TS</span><span>script.ts</span></div>
			<div class="actions">
				<button type="button" class="icon-btn" onclick={runEditorScript} title="Run (Ctrl+Enter)" aria-label="Run script">↻</button>
				<button type="button" class="icon-btn" onclick={() => (editorOpen = false)} title="Close Editor" aria-label="Close editor">×</button>
			</div>
		</header>
		<div class="editor-host" bind:this={editorHost}></div>
		{#if errorMessage}
			<div class="error-bar" role="alert">{errorMessage}</div>
		{/if}
	</section>

	{#if editorOpen}
		<hr
			class="splitter"
			aria-orientation="vertical"
			onpointerdown={startDrag}
			onpointermove={onDrag}
			onpointerup={() => (dragging = false)}
			onpointercancel={() => (dragging = false)}
		/>
	{/if}

	<section class="viewport-pane">
		<div id="viewport" class="viewport" bind:this={viewportHost}></div>
		<button
			type="button"
			class="toggle-btn"
			onclick={() => (editorOpen = !editorOpen)}
			title={editorOpen ? 'Hide editor' : 'Show editor'}
			aria-label="Toggle code editor"
		>&lt;/&gt;</button>
	</section>
</main>

<style>
	:global(html, body) { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #1a1e26; }
	.shell { display: flex; width: 100vw; height: 100vh; overflow: hidden; font-family: system-ui, -apple-system, sans-serif; }
	.shell.dragging { user-select: none; cursor: col-resize; }
	.editor-pane { display: flex; flex-direction: column; min-width: 260px; height: 100%; background: #282c34; border-right: 1px solid #181a1f; }
	.editor-pane.hidden { display: none; }
	.tab-bar { display: flex; align-items: center; justify-content: space-between; height: 34px; padding: 0 8px 0 0; background: #21252b; border-bottom: 1px solid #181a1f; color: #d7dae0; flex-shrink: 0; }
	.tab { display: flex; align-items: center; gap: 7px; height: 100%; padding: 0 14px; background: #282c34; border-right: 1px solid #181a1f; font-size: 12px; font-weight: 500; }
	.file-badge { font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 3px; background: #3178c6; color: #ffffff; letter-spacing: 0.02em; }
	.actions { display: flex; align-items: center; gap: 4px; }
	.icon-btn { width: 26px; height: 24px; border: 0; border-radius: 4px; background: transparent; color: #abb2bf; font-size: 15px; line-height: 1; cursor: pointer; display: grid; place-items: center; }
	.icon-btn:hover { background: #2c313c; color: #ffffff; }
	.editor-host { flex: 1; min-height: 0; overflow: hidden; }
	.error-bar { padding: 6px 12px; background: #3b1f24; border-top: 1px solid #6b2c35; color: #ffb3ba; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; max-height: 96px; overflow: auto; }
	.splitter { width: 5px; height: 100%; margin: 0; border: 0; cursor: col-resize; background: #181a1f; flex-shrink: 0; transition: background 0.15s; }
	.splitter:hover { background: #4d78cc; }
	.viewport-pane { position: relative; flex: 1; min-width: 0; height: 100%; background: #1a1e26; }
	.viewport { position: relative; width: 100%; height: 100%; overflow: hidden; }
	.viewport :global(.lil-gui.root) { position: absolute; top: 0; right: 0; z-index: 5; }
	.toggle-btn { position: absolute; right: 16px; bottom: 16px; z-index: 10; width: 42px; height: 42px; border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 999px; background: rgba(30, 33, 39, 0.88); color: #e6e8ec; font: 600 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace; cursor: pointer; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35); backdrop-filter: blur(6px); }
	.toggle-btn:hover { background: #2c313c; color: #ffffff; border-color: rgba(255, 255, 255, 0.3); }
</style>
