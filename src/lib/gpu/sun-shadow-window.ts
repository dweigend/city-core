/** Places the sun's shadow window over the casters, or near the camera once they outgrow it. */
import {
	Box3,
	type Camera,
	type DirectionalLight,
	Matrix4,
	type Object3D,
	Vector3
} from 'three/webgpu';
import { defaults, type StageSpec, type SunSpec, validateSun } from './renderer-options.ts';
import type { ShadowReceiver } from './shadow-receiver.ts';

/** Half edges of the square shadow window in meters. */
const extentRange = { min: 16, empty: 40, max: 130 } as const;
/** The window moves after the camera focus drifts by this share of its half edge. */
const followStep = 0.125;
/** Casters may exceed the window by this factor before it follows: box corners are rarely filled. */
const followFrom = 1.25;
/** Farthest shadow focus ahead of the camera, in half edges plus multiples of its height. */
const focusReach = { extent: 0.7, height: 2 } as const;
const normalBiasTexels = 1.4;
const defaultOffset = new Vector3(...defaults.sunOffset);
const origin = new Vector3();
const up = new Vector3(0, 1, 0);
const verticalUp = new Vector3(0, 0, 1);
const defaultAzimuth = Math.atan2(defaultOffset.x, defaultOffset.z);
const defaultElevation = Math.asin(defaultOffset.y / defaultOffset.length());

/** Owns the placement of one directional light's orthographic shadow camera (A8). */
export class SunShadowWindow {
	private readonly casters = new Box3();
	private readonly lightBox = new Box3();
	private readonly center = new Vector3();
	private readonly focus = new Vector3();
	private readonly forward = new Vector3();
	private readonly direction = new Vector3();
	private readonly lightToWorld = new Matrix4();
	private readonly worldToLight = new Matrix4();
	private readonly normalBias?: number;
	private distance?: number;
	private extent: number = extentRange.empty;
	private following = false;

	/** Derives the light basis from the active sun and syncs the initial receiver. */
	constructor(
		readonly sun: DirectionalLight,
		private readonly receiver: ShadowReceiver,
		stage?: Pick<StageSpec, 'sun' | 'shadowNormalBias'>
	) {
		this.distance = stage?.sun?.distance;
		this.normalBias = stage?.shadowNormalBias;
		this.syncPose();
	}

	/** Re-aims the window and schedules a refit on the next render. */
	setSun(pose: SunSpec): void {
		validateSun(pose);
		aimSun(this.sun, pose);
		this.distance = pose.distance;
		this.syncPose();
		this.sun.shadow.needsUpdate = true;
	}

	/** Refits changed casters and follows the camera when the window is too small. */
	update(root: Object3D, ground: Object3D, camera: Camera, changed: boolean): void {
		const { shadow } = this.sun;
		if (changed || shadow.needsUpdate) {
			this.fit(root, ground);
			shadow.needsUpdate = true;
		}
		if (this.follow(camera)) shadow.needsUpdate = true;
	}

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

	private syncPose(): void {
		const { sun } = this;
		this.direction.copy(sun.position).sub(sun.target.position).normalize();
		const lightUp = this.direction.x === 0 && this.direction.z === 0 ? verticalUp : up;
		sun.shadow.camera.up.copy(lightUp);
		this.lightToWorld.lookAt(this.direction, origin, lightUp);
		this.worldToLight.copy(this.lightToWorld).transpose();
		this.receiver.sync(sun);
	}

	private include(node: Object3D, excluded: Object3D): void {
		if (node === excluded || !node.visible) return;
		if (node.castShadow) this.casters.expandByObject(node);
		for (const child of node.children) this.include(child, excluded);
	}

	/** Half edge of the square around all casters as the sun sees them. */
	private lightExtent(): number {
		const { min, max } = this.lightBox.copy(this.casters).applyMatrix4(this.worldToLight);
		if (this.lightBox.isEmpty()) return 0;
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
		this.center.applyMatrix4(this.worldToLight);
		this.center.x = Math.round(this.center.x / texel) * texel;
		this.center.y = Math.round(this.center.y / texel) * texel;
		this.center.applyMatrix4(this.lightToWorld);
	}
	private get texelSize(): number {
		return (this.extent * 2) / this.sun.shadow.mapSize.x;
	}

	private place(): void {
		const { sun, center, extent, direction, lightBox } = this;
		const centerDepth = center.dot(direction);
		const front = lightBox.isEmpty() ? 0 : lightBox.max.z - centerDepth;
		const back = lightBox.isEmpty() ? 0 : centerDepth - lightBox.min.z;
		// Leave a meter between the closest caster and the minimum near plane at one meter.
		const distance = Math.max(this.distance ?? Math.max(55, extent * 1.6), front + 2);
		sun.target.position.copy(center);
		sun.target.updateMatrixWorld();
		sun.position.copy(center).addScaledVector(direction, distance);
		const { camera } = sun.shadow;
		camera.left = camera.bottom = -extent;
		camera.right = camera.top = extent;
		camera.near = Math.max(1, distance - Math.max(extent * 2.2, front + 1));
		camera.far = distance + Math.max(extent * 2.4, back + 1);
		camera.updateProjectionMatrix();
		sun.shadow.normalBias = this.normalBias ?? this.texelSize * normalBiasTexels;
		this.receiver.sync(sun);
	}
}

/** Applies the authored light pose before the shadow window takes ownership of its placement. */
export function aimSun(sun: DirectionalLight, pose: SunSpec = {}): void {
	const target = new Vector3(0, pose.targetY ?? 0, 0);
	const position = sunPosition(pose, target);
	const length = position.distanceTo(target);
	if (!Number.isFinite(length) || length === 0)
		throw new RangeError('stage.sun.position must be a finite nonzero distance from its target');
	sun.position.copy(position);
	sun.target.position.copy(target);
	if (pose.color !== undefined) sun.color.setHex(pose.color);
	if (pose.intensity !== undefined) sun.intensity = pose.intensity;
}

/** Uses the exact default Cartesian offset when there is no authored polar pose. */
function sunPosition(pose: SunSpec, target: Vector3): Vector3 {
	if (pose.position) return new Vector3(...pose.position);
	const { azimuth, elevation, distance } = pose;
	if (azimuth === undefined && elevation === undefined && distance === undefined)
		return target.clone().add(defaultOffset);
	const bearing = azimuth ?? defaultAzimuth;
	const pitch = elevation ?? defaultElevation;
	const horizontal = Math.abs(pitch) === Math.PI / 2 ? 0 : Math.cos(pitch);
	return new Vector3(
		Math.sin(bearing) * horizontal,
		Math.sin(pitch),
		Math.cos(bearing) * horizontal
	)
		.multiplyScalar(distance ?? defaultOffset.length())
		.add(target);
}
