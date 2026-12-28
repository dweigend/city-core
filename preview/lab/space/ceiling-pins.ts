/** Draws ceiling pin handles and owns their pointer capture and drag planes. */

import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import type { CeilingPoint } from '#lib';

const lift = 1.8;
const radius = 1.8;
const look = { idle: 0x1762ba, selected: 0xf88033 } as const;

type Handle = THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicNodeMaterial>;

interface PinView {
	readonly canvas: HTMLCanvasElement;
	readonly layer: THREE.Scene;
	readonly camera: THREE.Camera;
	readonly orbit: OrbitControls;
}

interface PinEdits {
	select(index: number): void;
	move(point: CeilingPoint): void;
	finish(): void;
	cancel(): void;
}

/** Mounts profile handles in the viewport layer. Dispose to release pointer capture and meshes. */
export function mountCeilingPins(
	view: PinView,
	edits: PinEdits
): {
	sync(points: readonly CeilingPoint[], selected: number): void;
	stop(): boolean;
	dispose(): void;
} {
	const group = new THREE.Group();
	group.name = 'Ceiling pins';
	const geometry = new THREE.SphereGeometry(radius);
	const idle = new THREE.MeshBasicNodeMaterial({ color: look.idle, fog: false });
	const active = new THREE.MeshBasicNodeMaterial({ color: look.selected, fog: false });
	const handles: Handle[] = [];
	let points: readonly CeilingPoint[] = [];
	view.layer.add(group);
	const drag = new PinDrag(view, handles, () => points, edits);

	/** Updates handle transforms and selection without writing a profile. */
	function sync(next: readonly CeilingPoint[], selected: number): void {
		points = next;
		while (handles.length > points.length) handles.pop()?.removeFromParent();
		points.forEach(([x, y, z], i) => {
			const handle = handles[i] ?? new THREE.Mesh(geometry, idle);
			if (!handles[i]) group.add(handle);
			handles[i] = handle;
			handle.position.set(x, y + lift, z);
			handle.material = i === selected ? active : idle;
		});
		group.updateMatrixWorld(true);
	}

	/** Unbinds pointer handlers and releases shared meshes and materials once. */
	function dispose(): void {
		if (!group.parent) return;
		drag.dispose();
		group.removeFromParent();
		geometry.dispose();
		idle.dispose();
		active.dispose();
	}
	return { sync, stop: () => drag.stop(), dispose };
}

interface Drag {
	readonly id: number;
	readonly orbitEnabled: boolean;
	readonly point: CeilingPoint;
	readonly plane: THREE.Plane;
	readonly start: THREE.Vector3;
	readonly vertical: boolean;
}

/** Owns one captured drag and restores the previous orbit state on release. */
class PinDrag {
	private readonly events = new AbortController();
	private readonly ray = new THREE.Raycaster();
	private drag?: Drag;

	/** Intercepts pin gestures on the viewport canvas before OrbitControls handles them. */
	constructor(
		private readonly view: PinView,
		private readonly handles: Handle[],
		private readonly points: () => readonly CeilingPoint[],
		private readonly edits: PinEdits
	) {
		const { canvas } = view;
		const options = { signal: this.events.signal, capture: true };
		canvas.addEventListener('pointerdown', (event) => this.start(event), options);
		canvas.addEventListener('pointermove', (event) => this.move(event), options);
		canvas.addEventListener('pointerup', (event) => this.end(event), options);
		canvas.addEventListener('pointercancel', (event) => this.end(event), options);
		canvas.addEventListener('lostpointercapture', (event) => this.end(event), options);
	}

	/** Restores orbit and releases capture before any edit callback runs. */
	stop(): boolean {
		if (!this.drag) return false;
		const { canvas, orbit } = this.view;
		const { id, orbitEnabled } = this.drag;
		this.drag = undefined;
		orbit.enabled = orbitEnabled;
		if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
		return true;
	}

	/** Cancels an unfinished gesture and unbinds pointer handlers. */
	dispose(): void {
		this.events.abort();
		this.cancel();
	}

	private start(event: PointerEvent): void {
		if (this.drag || event.button !== 0 || !this.handles.length) return;
		const { canvas, camera, orbit } = this.view;
		project(event, canvas, this.ray, camera);
		const handle = this.ray.intersectObjects<Handle>(this.handles)[0]?.object;
		const index = handle ? this.handles.indexOf(handle) : -1;
		const point = this.points()[index];
		if (!point) return;
		const plane = dragPlane(camera, this.handles[index].position, event.shiftKey);
		const start = this.ray.ray.intersectPlane(plane, new THREE.Vector3());
		if (!start) return;
		event.stopImmediatePropagation();
		this.edits.select(index);
		this.drag = {
			id: event.pointerId,
			orbitEnabled: orbit.enabled,
			point,
			plane,
			start,
			vertical: event.shiftKey
		};
		orbit.enabled = false;
		try {
			canvas.setPointerCapture(event.pointerId);
		} catch (error) {
			this.cancel();
			throw error;
		}
	}

	private move(event: PointerEvent): void {
		if (this.drag?.id !== event.pointerId) return;
		const { canvas, camera } = this.view;
		try {
			project(event, canvas, this.ray, camera);
			const hit = this.ray.ray.intersectPlane(this.drag.plane, new THREE.Vector3());
			if (hit) this.edits.move(dragPoint(this.drag, hit.sub(this.drag.start)));
		} catch (error) {
			this.cancel();
			throw error;
		}
	}

	private cancel(): void {
		if (this.stop()) this.edits.cancel();
	}

	private end(event: PointerEvent): void {
		if (this.drag?.id !== event.pointerId) return;
		if (event.type === 'pointerup' && this.stop()) this.edits.finish();
		else this.cancel();
	}
}

function dragPoint({ point: [x, y, z], vertical }: Drag, delta: THREE.Vector3): CeilingPoint {
	return vertical ? [x, y + delta.y, z] : [x + delta.x, y, z + delta.z];
}

function dragPlane(camera: THREE.Camera, center: THREE.Vector3, vertical: boolean): THREE.Plane {
	const normal = vertical
		? camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
		: new THREE.Vector3(0, 1, 0);
	return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, center);
}

function project(
	event: PointerEvent,
	canvas: HTMLCanvasElement,
	ray: THREE.Raycaster,
	camera: THREE.Camera
): void {
	const { left, top, width, height } = canvas.getBoundingClientRect();
	const x = (2 * (event.clientX - left)) / width - 1;
	const y = 1 - (2 * (event.clientY - top)) / height;
	camera.updateMatrixWorld();
	ray.setFromCamera(new THREE.Vector2(x, y), camera);
}
