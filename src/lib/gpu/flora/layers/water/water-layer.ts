/** Visible water: damp and mossy masonry, falling streaks and the levels in the cisterns (A8). */

import { texture } from 'three/tsl';
import { BufferGeometry, DataTexture, Mesh, type TextureNode } from 'three/webgpu';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import type { HydrologyPlan } from '../../../../sim/flora/hydrology/hydrology-types.ts';
import type { FloraLook } from '../../flora-uniforms.ts';
import { type FloraContext, type FloraLayer, INSTANCE_BUDGET } from '../flora-layer.ts';
import { cisternSites, gaugeColumn } from '../hardware/cistern-site.ts';
import { InstanceRows } from '../instance-rows.ts';
import { InstancedDraw, pointBounds } from '../instanced-draw.ts';
import { STREAK_STRIDE, waterStreaks } from './streak-records.ts';
import { arrangeWalls, paintAtlas } from './wall-atlas.ts';
import { createWallSkinGeometry } from './wall-skin-geometry.ts';
import { createWallSkinMaterial } from './wall-skin-material.ts';
import {
	createColumnGeometry,
	createColumnMaterial,
	createRibbonGeometry,
	createStreakMaterial
} from './water-materials.ts';

/** Owns the masonry skin with its atlas and two instanced draws. No draw casts a shadow. */
export class WaterLayer implements FloraLayer {
	private readonly fields: TextureNode<'vec4'> = texture(new DataTexture(new Uint8Array(4), 1, 1));
	private readonly skin: Mesh;
	private readonly streakRows: InstanceRows;
	private readonly columnRows: InstanceRows;
	private readonly streaks: InstancedDraw;
	private readonly columns: InstancedDraw;
	private hydrology?: HydrologyPlan;
	private hardware?: FloraPlan['hardware'];

	/** Attaches three empty draws. */
	constructor({ group, uniforms, isWebGpu }: FloraContext) {
		this.skin = new Mesh(new BufferGeometry(), createWallSkinMaterial(this.fields, uniforms));
		this.skin.name = 'flora-wall-skin';
		this.skin.renderOrder = 1;
		this.skin.visible = false;
		group.add(this.skin);
		this.streakRows = new InstanceRows(STREAK_STRIDE / 4, isWebGpu);
		this.columnRows = new InstanceRows(1, isWebGpu);
		this.streaks = new InstancedDraw(group, {
			name: 'flora-water-streaks',
			template: createRibbonGeometry,
			material: createStreakMaterial(this.streakRows, uniforms),
			order: 2
		});
		this.columns = new InstancedDraw(group, {
			name: 'flora-cistern-levels',
			template: createColumnGeometry,
			material: createColumnMaterial(this.columnRows, uniforms),
			order: 2
		});
	}

	/** Cuts a new skin after a change of the water, and new streaks also after one of the pipes. */
	sync(plan: FloraPlan): void {
		const { hydrology, hardware } = plan;
		if (hydrology !== this.hydrology) this.cutSkin(plan);
		if (hydrology === this.hydrology && hardware === this.hardware) return;
		const streaks = waterStreaks(plan, INSTANCE_BUDGET.streaks);
		fill(this.streaks, this.streakRows, streaks, STREAK_STRIDE);
		const levels = cisternSites(plan)
			.filter(({ cistern }) => cistern.fill > 0)
			.slice(0, INSTANCE_BUDGET.cisterns)
			.flatMap(gaugeColumn);
		fill(this.columns, this.columnRows, new Float32Array(levels), 4);
		this.hydrology = hydrology;
		this.hardware = hardware;
	}

	/** Hides moving and stored water. Damp walls and moss stay. */
	track({ showWater }: FloraLook): void {
		this.streaks.show(showWater ? undefined : 0);
		this.columns.show(showWater ? undefined : 0);
	}

	/** Releases draws, buffers and the atlas. Repeated calls are harmless. */
	dispose(): void {
		this.skin.removeFromParent();
		this.skin.geometry.dispose();
		for (const material of [this.skin.material].flat()) material.dispose();
		this.fields.value.dispose();
		for (const owned of [this.streaks, this.columns, this.streakRows, this.columnRows]) {
			owned.dispose();
		}
	}

	private cutSkin({ surfaces, hydrology }: FloraPlan): void {
		const atlas = arrangeWalls(surfaces.walls, hydrology);
		this.skin.geometry.dispose();
		this.skin.geometry = createWallSkinGeometry(atlas);
		this.skin.visible = atlas.tiles.length > 0;
		this.fields.value.dispose();
		this.fields.value = paintAtlas(atlas);
	}
}

function fill(draw: InstancedDraw, rows: InstanceRows, records: Float32Array, stride: number) {
	const count = records.length / stride;
	rows.replace(count, records);
	draw.fill(count, pointBounds(records, count, { stride, margin: 1 }));
}
