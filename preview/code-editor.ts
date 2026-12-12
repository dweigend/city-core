/** Mounts the TypeScript editor and binds its run and change callbacks. */

import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { basicSetup, EditorView } from 'codemirror';

/** Mounts CodeMirror in parent. The caller destroys the view to release its DOM and handlers. */
export function createCodeEditor(
	parent: HTMLElement,
	source: string,
	onRun: (view: EditorView) => void,
	onEdit: (view: EditorView) => void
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
				if (update.docChanged) onEdit(update.view);
			}),
			EditorView.domEventHandlers({
				keydown(event, view) {
					const runShortcut = (event.metaKey || event.ctrlKey) && event.key === 'Enter';
					if (!runShortcut) return false;
					event.preventDefault();
					onRun(view);
					return true;
				}
			})
		]
	});
}
