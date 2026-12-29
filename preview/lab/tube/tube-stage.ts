/** Place Tube prototypes on gallery plinths and fit the orbit beside the shared panel. */

import {
	Box3,
	BoxGeometry,
	InstancedMesh,
	Matrix4,
	Mesh,
	MeshStandardNodeMaterial,
	Spherical,
	Vector3
} from 'three/webgpu';
import { Envelope, EnvelopeSet, grammars } from '#lib';
import type { CityTemplate } from '../../viewport-template.ts';
import type { Lot, Mode } from './tube-lots.ts';

type Pose = {
	azimuth?: number;
	elevation?: number;
	distance?: number;
	target?: [number, number, number];
	position?: [number, number, number];
};

/** Attach a gallery to the template. The caller releases its nodes and plinths on replacement. */
export function mountGallery(template: CityTemplate, mode: Mode, sites: Lot[]) {
	const { scene, renderer } = template;
	const name = (i: number) => (mode === 'lod' ? 'house' : `house-${i}`);
	const unique = mode === 'lod' ? sites.slice(0, 1) : sites;
	const buildings = unique.map(
		({ volume, params }, i) =>
			new Envelope({ volume, name: name(i), floorHeight: 3, ...grammars.tube.resolve(params) })
	);
	const set = new EnvelopeSet({
		name: 'gallery',
		placements: sites.map(({ x, z }, i) => ({ prototype: name(i), position: [x, 0, z] }))
	});
	if (mode !== 'hero') set.add(...buildings);
	const node = mode === 'hero' ? buildings[0] : set;
	scene.add(node);
	const bounds = sites.map((site, i) => lotBounds(buildings[i] ?? buildings[0], site));
	const whole = bounds.reduce((box, item) => box.union(item), new Box3());
	const bases = plinths(mode === 'block' ? [whole] : bounds);
	renderer.threeScene.add(bases);
	renderer.envelopeStyle.lod.enabled = mode === 'lod';
	const frame = () => fit(template, mode, whole, set);
	return {
		frame,
		update(next: Lot[]) {
			buildings.forEach((house, i) => {
				house.setValues({ params: { ...next[i].params } });
			});
		},
		inspect(layer: number, silhouette: boolean) {
			bases.visible = !silhouette;
			inspect(template, mode, layer, silhouette);
		},
		dispose() {
			scene.remove(node);
			bases.removeFromParent();
			bases.material.dispose();
			bases.geometry.dispose();
			bases.dispose();
		}
	};
}

function lotBounds({ volume }: Envelope, { x, z }: Lot) {
	const box = new Box3();
	for (const tier of volume.tiers) {
		// The base ring of a sphere is its pole; only the profile holds the full width.
		const corners = [tier.ring, ...(tier.profile ?? []).map(({ ring }) => ring)].flat();
		for (const [u, v] of corners) box.expandByPoint(new Vector3(x + u, 0, z + v));
	}
	box.expandByScalar(2.5);
	box.max.y = volume.topY + 4;
	return box;
}

function plinths(boxes: Box3[]) {
	const base = new InstancedMesh(
		new BoxGeometry(),
		new MeshStandardNodeMaterial({ color: 0xd9d8d2, roughness: 0.87 }),
		boxes.length
	);
	boxes.forEach((box, i) => {
		const center = box.getCenter(new Vector3());
		const size = box.getSize(new Vector3());
		base.setMatrixAt(
			i,
			new Matrix4().makeScale(size.x, 0.67, size.z).setPosition(center.x, -0.34, center.z)
		);
	});
	base.receiveShadow = true;
	return base;
}

// Native batches exist after the scene sync. Apply diagnostic masks once before shadow submission.
function inspect({ renderer }: CityTemplate, mode: Mode, layer: number, silhouette: boolean) {
	const stage = renderer.threeScene;
	renderer.autoUpdateShadows = false;
	const previous = stage.onBeforeRender;
	stage.onBeforeRender = (...args) => {
		stage.onBeforeRender = previous;
		previous.call(stage, ...args);
		stage.traverseVisible((mesh) => {
			if (!(mesh instanceof Mesh)) return;
			const view = mesh.material.userData.tubeView;
			if (!view) return;
			const x = mesh instanceof InstancedMesh ? mesh.instanceMatrix.array[12] : 0;
			view.layer.value = layer || (mode === 'layers' ? layerAt(x) : 0);
			view.silhouette.value = Number(silhouette);
		});
	};
}

function layerAt(x: number) {
	if (x < 0) return 1;
	return x === 0 ? 2 : 0;
}

/** Set an absolute pose or update individual orbit coordinates in radians and meters. */
export function setCamera({ camera, controls }: CityTemplate, pose: Pose): void {
	const orbit = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
	if (pose.target) controls.target.fromArray(pose.target);
	if (pose.position) camera.position.fromArray(pose.position);
	else
		camera.position
			.setFromSphericalCoords(
				pose.distance ?? orbit.radius,
				pose.elevation === undefined ? orbit.phi : Math.PI / 2 - pose.elevation,
				pose.azimuth ?? orbit.theta
			)
			.add(controls.target);
	camera.far = Math.max(1000, camera.position.distanceTo(controls.target) * 4);
	camera.updateProjectionMatrix();
	controls.update();
}

const angles: Partial<Record<Mode, [number, number]>> = {
	hero: [0.57, 0.32],
	block: [0.54, 0.61],
	'seed-grid': [0.26, 0.8],
	lod: [-0.18, 0.31]
};

function fit(template: CityTemplate, mode: Mode, box: Box3, set: EnvelopeSet) {
	const { renderer, gui, camera, controls } = template;
	const { clientWidth: width, clientHeight: height } = renderer.domElement;
	if (!width || !height) return;
	const panel = gui.domElement.classList.contains('closed')
		? 0
		: Math.min(width * 0.48, gui.domElement.offsetWidth);
	camera.fov = 34;
	camera.setViewOffset(width, height, panel * 0.42, 0, width, height);
	const [azimuth, elevation] = angles[mode] ?? [0.14, 0.29];
	box.getCenter(controls.target);
	const half = box.getSize(new Vector3()).multiplyScalar(0.5);
	const across = half.x * Math.cos(azimuth) + half.z * Math.abs(Math.sin(azimuth));
	const depth = half.z * Math.cos(azimuth) + half.x * Math.abs(Math.sin(azimuth));
	const rise = half.y * Math.cos(elevation) + depth * Math.sin(elevation);
	const near = depth * Math.cos(elevation) + half.y * Math.sin(elevation);
	const span = Math.max((across * height) / (width - panel), rise);
	const distance = near + (span * 1.12) / Math.tan((camera.fov * Math.PI) / 360);
	setCamera(template, { azimuth, elevation, distance });
	if (mode !== 'lod') return;
	const ranges = set.placements.map((_, i) =>
		camera.position.distanceTo(new Vector3().fromArray(set.spheres, i * 4))
	);
	const lod = renderer.envelopeStyle.lod;
	lod.near = 0;
	lod.mid = (ranges[1] + ranges[2]) / 2;
	lod.near = (ranges[0] + ranges[1]) / 2;
}

/** Refit when the editor split or control panel changes. Disconnect on script cleanup. */
export function watchFrame(template: CityTemplate, frame: () => void): () => void {
	const resize = new ResizeObserver(frame);
	resize.observe(template.renderer.domElement);
	const panel = new MutationObserver(frame);
	panel.observe(template.gui.domElement, { attributes: true, attributeFilter: ['class', 'style'] });
	return () => {
		resize.disconnect();
		panel.disconnect();
	};
}
