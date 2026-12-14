/** Edits the active root's ceiling through viewport controls and renderer-local drafts. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import type { CeilingOptions, CeilingPoint, Space, SpaceStyle } from '#lib';
import { sameCeiling } from '#lib/sim/space/ceiling.ts';
import { mountCeilingPanel } from './ceiling-panel.ts';
import { mountCeilingPins } from './ceiling-pins.ts';

type Profile = Required<CeilingOptions>;
type Input = 'base' | 'height' | 'pin';
type NumberInput = Exclude<Input, 'pin'>;

const newPinHeight = 24;
const newPinRadius = 19;
const pinSiteAttempts = 64;
const turn = Math.PI * (3 - Math.sqrt(5));

/** Binds the active root to the viewport's Ceiling folder and pin handles. */
export class CeilingControls {
	private readonly previous = new WeakMap<Space, Profile>();
	private readonly events = new AbortController();
	private readonly pins: ReturnType<typeof mountCeilingPins>;
	private readonly panel: ReturnType<typeof mountCeilingPanel>;
	private root?: Space;
	private confirmed?: Profile;
	private selected = 0;
	private draft?: { input: Input; ceiling: Profile };

	/** Mounts controls and handles. Sync with the active root after each scene change. */
	constructor(
		folder: GUI,
		private readonly style: SpaceStyle,
		view: Parameters<typeof mountCeilingPins>[0]
	) {
		this.pins = mountCeilingPins(view, {
			select: (index) => this.select(index),
			move: (point) => this.move('pin', point),
			finish: () => this.finish('pin'),
			cancel: () => this.resetGesture()
		});
		this.panel = mountCeilingPanel(folder, this.events.signal, {
			enable: (active) => this.enable(active),
			change: (input, value) => this.change(input, value),
			finish: (input) => this.finish(input),
			add: () => this.add(),
			remove: () => this.remove()
		});
		const options = { capture: true, signal: this.events.signal };
		window.addEventListener('keydown', (event) => this.escape(event), options);
		window.addEventListener('pointercancel', () => this.cancelSlider(), options);
	}

	/** Updates confirmed inputs and cancels gestures when their root or profile changes. */
	sync(root: Space | undefined): void {
		const ceiling = root?.ceiling;
		if (root === this.root && sameCeiling(ceiling, this.confirmed)) return;
		if (root !== this.root) this.selected = 0;
		this.root = root;
		this.confirmed = ceiling;
		if (root && ceiling) this.previous.set(root, ceiling);
		this.resetGesture();
	}

	/** Clears a pending preview and releases pin and keyboard listeners. */
	dispose(): void {
		this.events.abort();
		this.sync(undefined);
		this.pins.dispose();
	}

	private show(ceiling = this.root?.ceiling): void {
		const points = ceiling?.points ?? [];
		this.selected = Math.max(0, Math.min(this.selected, points.length - 1));
		this.pins.sync(points, this.selected);
		this.panel.sync(Boolean(this.root), ceiling, points[this.selected], this.draft?.input);
	}

	private clear(): void {
		this.draft = undefined;
		if (this.style.ceilingPreview !== null) this.style.ceilingPreview = null;
	}

	private resetGesture(): void {
		this.pins.stop();
		if (this.draft && this.draft.input !== 'pin') this.panel.cancel();
		this.clear();
		this.show();
	}

	private select(index: number): void {
		this.clear();
		this.selected = index;
		this.show();
	}

	private escape(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || !(this.pins.stop() || this.draft)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		this.resetGesture();
	}

	private cancelSlider(): void {
		if (this.draft && this.draft.input !== 'pin') this.resetGesture();
	}

	private preview(input: Input, ceiling: Profile): void {
		const space = this.root;
		if (!space) return;
		try {
			this.style.ceilingPreview = { space, ceiling };
			this.draft = { input, ceiling };
			this.show(ceiling);
		} catch (error) {
			this.resetGesture();
			throw error;
		}
	}

	private current(input: Input): Profile | undefined {
		return this.draft?.input === input ? this.draft.ceiling : this.root?.ceiling;
	}

	private change(input: NumberInput, value: number): void {
		const ceiling = this.current(input);
		if (!ceiling) return;
		if (input === 'base' && value !== ceiling.base)
			this.preview(input, { ...ceiling, base: value });
		const point = ceiling.points[this.selected];
		if (input === 'height' && point) this.move(input, [point[0], value, point[2]]);
	}

	private move(input: 'pin' | 'height', point: CeilingPoint): void {
		const ceiling = this.current(input);
		const original = ceiling?.points[this.selected];
		if (!ceiling || !original || original.every((value, i) => value === point[i])) return;
		const points = ceiling.points.slice();
		points[this.selected] = point;
		if (!hasSite(ceiling.points, point, this.selected)) this.preview(input, { ...ceiling, points });
	}

	private commit(ceiling: CeilingOptions | undefined): void {
		const root = this.root;
		this.clear();
		try {
			root?.setValues({ ceiling });
		} finally {
			this.resetGesture();
		}
	}

	private finish(input: Input): void {
		if (this.draft?.input === input) this.commit(this.draft.ceiling);
	}

	private enable(active: boolean): void {
		const root = this.root;
		if (root) this.commit(active ? (this.previous.get(root) ?? { points: [] }) : undefined);
	}

	private add(): void {
		const root = this.root;
		const ceiling = root?.ceiling;
		if (!root || !ceiling) return;
		const point = newPoint(root, ceiling.points);
		if (!point) return;
		const points = [...ceiling.points, point];
		this.commit({ ...ceiling, points });
		this.select(points.length - 1);
	}

	private remove(): void {
		const ceiling = this.root?.ceiling;
		if (ceiling)
			this.commit({ ...ceiling, points: ceiling.points.filter((_, i) => i !== this.selected) });
	}
}

function hasSite(points: readonly CeilingPoint[], [x, , z]: CeilingPoint, except = -1): boolean {
	return points.some(([otherX, , otherZ], i) => i !== except && otherX === x && otherZ === z);
}

function newPoint(root: Space, points: readonly CeilingPoint[]): CeilingPoint | undefined {
	const { min, max } = root.complex.footprintBounds;
	const centerX = min[0] / 2 + max[0] / 2;
	const centerZ = min[1] / 2 + max[1] / 2;
	const radius = Math.max(1, Math.min(newPinRadius, (max[0] - min[0]) / 3, (max[1] - min[1]) / 3));
	for (let i = 0; i < pinSiteAttempts; i++) {
		const angle = turn * (points.length + i);
		const point: CeilingPoint = [
			centerX + radius * Math.cos(angle),
			newPinHeight,
			centerZ + radius * Math.sin(angle)
		];
		if (!hasSite(points, point)) return point;
	}
	return undefined;
}
