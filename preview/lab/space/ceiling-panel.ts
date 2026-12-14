/** Connects lil-gui inputs to the ceiling editor's draft and commit callbacks. */

import type { GUI, NumberController } from 'three/addons/libs/lil-gui.module.min.js';
import type { CeilingOptions, CeilingPoint } from '#lib';

type Profile = Required<CeilingOptions>;
type NumberInput = 'base' | 'height';
type Input = NumberInput | 'pin';

const range = { min: -12, max: 60, step: 0.1 } as const;

interface PanelEdits {
	enable(active: boolean): void;
	change(input: NumberInput, value: number): void;
	finish(input: Input): void;
	add(): void;
	remove(): void;
}

/** Adds the ceiling controls to the supplied lil-gui folder. */
export function mountCeilingPanel(folder: GUI, signal: AbortSignal, edits: PanelEdits) {
	const model = { enabled: false, base: 0, height: 0 };
	const confirmed = { base: 0, height: 0 };
	const gesture = trackPointer(folder.domElement, signal);
	const enabled = folder.add(model, 'enabled').name('Enabled').onChange(edits.enable);
	const base = addSlider(folder, model, 'base', 'Base (m)', change, edits.finish);
	const height = addSlider(folder, model, 'height', 'Height (m)', change, edits.finish);
	const add = folder.add(edits, 'add').name('Add pin');
	const remove = folder.add(edits, 'remove').name('Remove pin');

	function change(key: NumberInput, value: number): void {
		if (gesture.cancelled()) model[key] = confirmed[key];
		else edits.change(key, value);
	}

	function sync(
		hasRoot: boolean,
		ceiling: Profile | undefined,
		point: CeilingPoint | undefined,
		input?: Input
	): void {
		model.enabled = Boolean(ceiling);
		model.base = ceiling?.base ?? 0;
		model.height = point?.[1] ?? 0;
		enabled.enable(hasRoot).updateDisplay();
		if (input !== 'base') {
			confirmed.base = model.base;
			updateSlider(base, model.base, Boolean(ceiling));
		}
		if (input !== 'height') {
			confirmed.height = model.height;
			updateSlider(height, model.height, Boolean(point));
		}
		add.enable(Boolean(ceiling));
		remove.enable(Boolean(point));
	}
	return { sync, cancel: gesture.cancel };
}

function addSlider<Key extends NumberInput>(
	folder: GUI,
	model: { enabled: boolean; base: number; height: number },
	key: Key,
	label: string,
	change: PanelEdits['change'],
	finish: PanelEdits['finish']
): NumberController<typeof model, Key> {
	return folder
		.add(model, key, range.min, range.max, range.step)
		.name(label)
		.decimals(1)
		.onChange((value) => change(key, value))
		.onFinishChange(() => finish(key));
}

function updateSlider<Key extends NumberInput>(
	slider: NumberController<{ enabled: boolean; base: number; height: number }, Key>,
	value: number,
	enabled: boolean
): void {
	slider.min(Math.min(range.min, value)).max(Math.max(range.max, value)).enable(enabled);
	slider.$input.value = value.toFixed(1);
	slider.updateDisplay();
}

function trackPointer(element: HTMLElement, signal: AbortSignal) {
	let pointer: number | undefined;
	let cancelled = false;
	const options = { capture: true, signal };
	element.addEventListener(
		'pointerdown',
		(event) => {
			pointer = event.pointerId;
			cancelled = false;
		},
		options
	);
	function release(event: PointerEvent): void {
		if (event.pointerId === pointer) pointer = undefined;
	}
	window.addEventListener('pointerup', release, options);
	window.addEventListener('pointercancel', release, options);
	return {
		cancelled: () => pointer !== undefined && cancelled,
		cancel: () => {
			cancelled = true;
		}
	};
}
