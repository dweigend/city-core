/** Places the sun's shadow window over the casters, or near the camera once they outgrow it. */

import {
	Box3,
	type Camera,
	type DirectionalLight,
	Matrix4,
	type Object3D,
	Vector3
} from 'three/webgpu';

/** Half edges of the square shadow window in meters. */
const extentRange = { min: 16, empty: 40, max: 130 } as const;
/** The window moves after the camera focus drifts by this share of its half edge. */
const followStep = 0.125;
/** Casters may exceed the window by this factor before it follows: box corners are rarely filled. */
const followFrom = 1.25;
/** Farthest shadow focus ahead of the camera, in half edges plus multiples of its height. */
const focusReach = { extent: 0.7, height: 2 } as const;
const normalBiasTexels = 1.4;
const towardsSun = new Vector3(30, 45, 25).normalize();
const lightToWorld = new Matrix4().lookAt(towardsSun, new Vector3(), new Vector3(0, 1, 0));
const worldToLight = lightToWorld.clone().transpose();

/** Owns the placement of one directional light's orthographic shadow camera (A8). */
export class SunShadowWindow {
	private readonly casters = new Box3();
	private readonly lightBox = new Box3();
	private readonly center = new Vector3();
	private readonly focus = new Vector3();
	private readonly forward = new Vector3();
	private extent: number = extentRange.empty;
	private following = false;

	/** Takes over the position, target and shadow camera of `sun`. */
	constructor(private readonly sun: DirectionalLight) {}

	/** Measures all visible casters under `root` after a structural change. */
	fit(root: Object3D, excluded: Object3D): void {
		this.casters.makeEmpty();
		root.updateMatrixWorld(true);
		this.include(root, excluded);
		const { casters, center } = this;
		const radius = casters.isEmpty() ? 0 : casters.getSize(this.focus).length() * 0.65 + 4;
		this.following = this.lightExtent() > extentRange.max * followFrom;
		this.extent = casters.isEmpty()
			? extentRange.empty
			: Math.min(extentRange.max, Math.max(extentRange.min, Math.ceil(radius)));
		if (casters.isEmpty()) center.set(0, 0, 0);
		else casters.getCenter(center);
		this.place();
	}

	/** Re-centers a window that cannot cover all casters. Returns true when it moved. */
	follow(camera: Camera): boolean {
		if (!this.following) return false;
		const focus = this.focusOf(camera);
		if (focus.distanceTo(this.center) < this.extent * followStep) return false;
		this.center.copy(focus);
		this.snapToTexels();
		this.place();
		return true;
	}

	private include(node: Object3D, excluded: Object3D): void {
		if (node === excluded || !node.visible) return;
		if (node.castShadow) this.casters.expandByObject(node);
		for (const child of node.children) this.include(child, excluded);
	}

	/** Half edge of the square around all casters as the sun sees them. */
	private lightExtent(): number {
		if (this.casters.isEmpty()) return 0;
		const { min, max } = this.lightBox.copy(this.casters).applyMatrix4(worldToLight);
		return Math.max(max.x - min.x, max.y - min.y) / 2;
	}

	/** Point on the casters' middle plane that the camera looks at, kept near and inside them. */
	private focusOf(camera: Camera): Vector3 {
		const { casters, focus, forward } = this;
		const middle = (casters.min.y + casters.max.y) / 2;
		camera.getWorldPosition(focus);
		camera.getWorldDirection(forward);
		const drop = focus.y - middle;
		const level = Math.hypot(forward.x, forward.z);
		const reach = this.extent * focusReach.extent + Math.abs(drop) * focusReach.height;
		const ahead = forward.y * drop < 0 ? Math.min(reach, (level * drop) / -forward.y) : reach;
		if (level > 0) focus.addScaledVector(forward.setY(0), ahead / level);
		return casters.clampPoint(focus.setY(middle), focus);
	}

	/** Moves only by whole shadow texels, so static shadow edges do not shimmer. */
	private snapToTexels(): void {
		const texel = this.texelSize;
		this.center.applyMatrix4(worldToLight);
		this.center.x = Math.round(this.center.x / texel) * texel;
		this.center.y = Math.round(this.center.y / texel) * texel;
		this.center.applyMatrix4(lightToWorld);
	}

	private get texelSize(): number {
		return (this.extent * 2) / this.sun.shadow.mapSize.x;
	}

	private place(): void {
		const { sun, center, extent } = this;
		const distance = Math.max(55, extent * 1.6);
		sun.target.position.copy(center);
		sun.target.updateMatrixWorld();
		sun.position.copy(center).addScaledVector(towardsSun, distance);
		const { camera } = sun.shadow;
		camera.left = camera.bottom = -extent;
		camera.right = camera.top = extent;
		camera.near = Math.max(1, distance - extent * 2.2);
		camera.far = distance + extent * 2.4;
		camera.updateProjectionMatrix();
		sun.shadow.normalBias = this.texelSize * normalBiasTexels;
	}
}
