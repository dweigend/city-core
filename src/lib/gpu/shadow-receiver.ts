/** Shares orthographic shadow-bias compensation across materials on one renderer. */

import { float, normalWorld, positionWorld, uniform } from 'three/tsl';
import { type DirectionalLight, type Node, Vector3 } from 'three/webgpu';

/** Sub-texel depth clearance for PCF comparisons. */
const clearanceTexels = 0.65;

/** A8 uniforms refreshed whenever the renderer places its sun shadow camera. */
export class ShadowReceiver {
	private readonly direction = uniform(new Vector3());
	private readonly normalBias = uniform(0);
	private readonly offset = uniform(0);

	/** Updates the world-space offsets from a directional light's current shadow camera. */
	sync(sun: DirectionalLight): void {
		const { shadow } = sun;
		const { near, far, left, right } = shadow.camera;
		const depth = far - near;
		const texel = (right - left) / shadow.mapSize.width;
		this.direction.value.copy(sun.position).sub(sun.target.position).normalize();
		this.normalBias.value = shadow.normalBias;
		this.offset.value = depth * (shadow.bias + (clearanceTexels * texel) / depth);
	}

	/**
	 * Lookup for thin sheets whose caster lies in their own plane, such as double-sided panels. It
	 * keeps the normal bias, which `positionNode()` cancels for closed solids.
	 */
	sheetPositionNode(): Node<'vec3'> {
		return this.positionNode(this.normalBias);
	}

	/** World-space shadow lookup with optional shader-driven normal lift in meters. */
	positionNode(liftNode: Node<'float'> = float(0)): Node<'vec3'> {
		return positionWorld
			.add(normalWorld.mul(liftNode.sub(this.normalBias)))
			.add(this.direction.mul(this.offset));
	}
}
