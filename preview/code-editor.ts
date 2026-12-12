// Mounts the TypeScript editor and binds its run and change callbacks.

import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { basicSetup, EditorView } from 'codemirror';

export function createCodeEditor(
	parent: HTMLElement,
	source: string,
	onRun: () => void,
	onEdit: () => void
): EditorView {
	return new EditorView({
		doc: source,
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
			EditorView.updateListener.of((update) => {
				if (update.docChanged) onEdit();
			}),
			EditorView.domEventHandlers({
				keydown(event) {
					const runShortcut = (event.metaKey || event.ctrlKey) && event.key === 'Enter';
					if (!runShortcut) return false;
					event.preventDefault();
					onRun();
					return true;
				}
			})
		]
	});
}
