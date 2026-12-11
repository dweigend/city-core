import * as THREE from 'three/webgpu';
import { rng } from '../sim/rng.ts';
import type { CityScene } from '../sim/scene.ts';

export const defaults = {
	background: 0x1a1e26,
	groundSize: 40,
	groundColor: 0x252b36,
	gridColor: 0x394254,
	maxBlocks: 64
} as const;

export interface CityRendererOptions {
	canvas?: HTMLCanvasElement;
	container?: HTMLElement;
	antialias?: boolean;
	pixelRatio?: number;
}

export interface RenderStats {
	drawCalls: number;
	frameMs: number;
}

const PALETTE = [0xd8c3a5, 0x8e9aaf, 0xc87d65, 0x7393a7, 0xb5b8a3];
const GOLDEN_ANGLE = 2.399963229728653;

function buildLights(): THREE.Group {
	const group = new THREE.Group();
	const hemi = new THREE.HemisphereLight(0xdce6f5, 0x2a2f3a, 0.9);
	const sun = new THREE.DirectionalLight(0xfff4e4, 2.2);
	sun.position.set(12, 18, 10);
	sun.castShadow = true;
	sun.shadow.mapSize.set(1024, 1024);
	sun.shadow.camera.near = 1;
	sun.shadow.camera.far = 50;
	const extent = 14;
	sun.shadow.camera.left = -extent;
	sun.shadow.camera.right = extent;
	sun.shadow.camera.top = extent;
	sun.shadow.camera.bottom = -extent;
	sun.shadow.bias = -0.0005;

	const rim = new THREE.DirectionalLight(0x7fa6d6, 0.5);
	rim.position.set(-10, 8, -12);
	group.add(hemi, sun, rim);
	return group;
}

function buildGround(): {
	group: THREE.Group;
	disposables: (THREE.BufferGeometry | THREE.Material)[];
} {
	const group = new THREE.Group();
	const geo = new THREE.PlaneGeometry(defaults.groundSize, defaults.groundSize);
	const mat = new THREE.MeshStandardNodeMaterial({
		color: defaults.groundColor,
		roughness: 0.92,
		metalness: 0.05
	});
	const plane = new THREE.Mesh(geo, mat);
	plane.rotation.x = -Math.PI / 2;
	plane.receiveShadow = true;

	const grid = new THREE.GridHelper(
		defaults.groundSize,
		defaults.groundSize,
		defaults.gridColor,
		0x2e3544
	);
	grid.position.y = 0.005;
	group.add(plane, grid);
	return { group, disposables: [geo, mat, grid.geometry, grid.material] };
}

export class CityRenderer {
	readonly renderer: THREE.WebGPURenderer;
	readonly threeScene: THREE.Scene;
	readonly domElement: HTMLCanvasElement;
	readonly stats: RenderStats = { drawCalls: 0, frameMs: 0 };

	private blocks: THREE.InstancedMesh;
	private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
	private ownedContainer?: HTMLElement;
	private disposal?: Promise<void>;
	private lastKey = '';
	private dummy = new THREE.Object3D();
	private color = new THREE.Color();

	constructor(opts: CityRendererOptions = {}) {
		this.renderer = new THREE.WebGPURenderer({
			canvas: opts.canvas,
			antialias: opts.antialias ?? true
		});
		this.renderer.setPixelRatio(opts.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2));
		this.renderer.shadowMap.enabled = true;
		this.renderer.shadowMap.type = THREE.PCFShadowMap;
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.05;
		this.domElement = this.renderer.domElement;
		this.domElement.style.display = 'block';

		if (opts.container) {
			if (!opts.canvas) opts.container.appendChild(this.domElement);
			this.ownedContainer = opts.canvas ? undefined : opts.container;
			this.setSize(opts.container.clientWidth || 800, opts.container.clientHeight || 600);
		}

		this.threeScene = new THREE.Scene();
		this.threeScene.background = new THREE.Color(defaults.background);
		this.threeScene.fog = new THREE.Fog(defaults.background, 24, 65);
		this.threeScene.add(buildLights());

		const ground = buildGround();
		this.threeScene.add(ground.group);
		this.disposables.push(...ground.disposables);

		const blockGeo = new THREE.BoxGeometry(1, 1, 1);
		const blockMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.65, metalness: 0.1 });
		this.blocks = new THREE.InstancedMesh(blockGeo, blockMat, defaults.maxBlocks);
		this.blocks.castShadow = true;
		this.blocks.receiveShadow = true;
		this.blocks.count = 0;
		this.threeScene.add(this.blocks);
		this.disposables.push(blockGeo, blockMat);
	}

	async init(): Promise<void> {
		await this.renderer.init();
	}

	get backend(): 'webgpu' | 'webgl2' | null {
		if (!this.renderer.initialized || this.disposal) return null;
		return this.renderer.backend instanceof THREE.WebGPUBackend ? 'webgpu' : 'webgl2';
	}

	setSize(width: number, height: number): void {
		this.renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
	}

	render(scene: CityScene, camera: THREE.Camera): void {
		const start = performance.now();
		this.syncScene(scene);
		this.renderer.info.reset();
		this.renderer.render(this.threeScene, camera);
		this.stats.drawCalls = this.renderer.info.render.drawCalls;
		this.stats.frameMs = performance.now() - start;
	}

	dispose(): Promise<void> {
		if (this.disposal) return this.disposal;
		this.blocks.dispose();
		for (const item of this.disposables) item.dispose();
		this.disposables = [];
		if (this.domElement.parentElement === this.ownedContainer) this.domElement.remove();
		this.disposal = this.renderer.dispose().catch((error: unknown) => {
			// Three.js rethrows a failed init from dispose().
			if (this.renderer.initialized) throw error;
		});
		return this.disposal;
	}

	private syncScene(scene: CityScene): void {
		const key = this.sceneKey(scene);
		if (key === this.lastKey) return;
		this.lastKey = key;

		const count = Math.min(defaults.maxBlocks, 5 + scene.step * 2 + scene.children.length * 3);
		const rand = rng(scene.seed);
		const angleOffset = rand() * Math.PI * 2;

		for (let i = 0; i < count; i++) {
			const radius = i === 0 ? 0 : 1.55 * Math.sqrt(i);
			const angle = angleOffset + i * GOLDEN_ANGLE;
			const w = i === 0 ? 1.6 + rand() * 0.7 : 0.75 + rand() * 0.85;
			const d = i === 0 ? 1.6 + rand() * 0.7 : 0.75 + rand() * 0.85;
			const h =
				(i === 0 ? 2.4 + rand() * 2.2 : 0.7 + rand() * 2.6) * (1 + Math.min(scene.step, 12) * 0.05);

			this.dummy.position.set(Math.cos(angle) * radius, h * 0.5, Math.sin(angle) * radius);
			this.dummy.rotation.set(0, (rand() - 0.5) * 0.5, 0);
			this.dummy.scale.set(w, h, d);
			this.dummy.updateMatrix();
			this.blocks.setMatrixAt(i, this.dummy.matrix);

			const hex = PALETTE[Math.floor(rand() * PALETTE.length)];
			this.color.setHex(hex).offsetHSL(0, 0, (rand() - 0.5) * 0.08);
			this.blocks.setColorAt(i, this.color);
		}
		this.blocks.count = count;
		this.blocks.instanceMatrix.needsUpdate = true;
		if (this.blocks.instanceColor) this.blocks.instanceColor.needsUpdate = true;
	}

	private sceneKey(scene: CityScene): string {
		let childHash = '';
		for (const child of scene.children) childHash += `,${child.seed}`;
		return `${scene.seed}:${scene.step}:${childHash}`;
	}
}
