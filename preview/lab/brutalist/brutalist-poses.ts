/** Authored camera poses of the Brutalist building studies. */

import type { Vec3 } from '#lib';
import type { CityTemplate } from '../../viewport-template.ts';
import type { StudyVolume } from './brutalist-volumes.ts';

/** Camera position and look target in meters, with vertical field of view in degrees. */
interface StudyPose {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly fov: number;
}

/** Named photograph from the Camera menu. */
export type CameraName = (typeof cameraNames)[number] | (typeof campusCameras)[number];

/** Available camera poses. */
export const cameraNames = ['Hero', 'Close-up 10 m', 'Aerial', 'Rear', 'Street-Row'] as const;

/** Overview and street-height poses shown for Campus-100. */
export const campusCameras = ['Campus Overview', 'Campus Street'] as const;

const campusPoses = {
	'Campus Overview': { eye: [110, 285, 150], target: [0, 0, 0], fov: 57 },
	'Campus Street': { eye: [2, 2.8, 92], target: [-3, 5.7, 30], fov: 56 }
} as const satisfies Record<(typeof campusCameras)[number], StudyPose>;

/** Street-height photograph shared by the block and the attached row. */
const streetRowPose = { eye: [15, 5, 57], target: [0, 8, 0], fov: 35 } as const;

/** Camera poses of the block, and defaults for other single volumes. */
const blockPoses = {
	Hero: { eye: [32, 5, 46], target: [0, 10.1, 0], fov: 34 },
	'Close-up 10 m': { eye: [12, 8.3, 15.1], target: [6, 8.3, 7.1], fov: 37 },
	Aerial: { eye: [32, 34, 43], target: [0, 9.5, 0], fov: 34 },
	Rear: { eye: [-28, 12, -43], target: [0, 10, 0], fov: 35 },
	'Street-Row': streetRowPose
} as const satisfies Readonly<Record<string, StudyPose>>;

/** Camera overrides for authored single volumes and the shared-wall street row. */
const volumePoses: Partial<Record<StudyVolume, Readonly<Record<string, StudyPose>>>> = {
	tower: {
		Hero: { eye: [46, 7, 75], target: [0, 21, 0], fov: 36 },
		'Close-up 10 m': { eye: [9, 8.3, 14], target: [3, 8.3, 6], fov: 37 },
		Aerial: { eye: [40, 56, 63], target: [0, 20, 0], fov: 36 },
		Rear: { eye: [-44, 13, -70], target: [0, 21, 0], fov: 36 }
	},
	'l-form': {
		Hero: { eye: [36, 16, 44], target: [0, 9.5, 0], fov: 35 },
		'Close-up 10 m': { eye: [-4, 8.3, 19], target: [-10, 8.3, 11], fov: 37 }
	},
	cylinder: { Hero: { eye: [32, 7, 46], target: [0, 11.6, 0], fov: 36 } },
	'u-block': {
		Hero: { eye: [27, 17, 47], target: [0, 8.2, 0], fov: 37 },
		'Close-up 10 m': { eye: [2.5, 7, 21], target: [-6, 7.2, 4], fov: 40 },
		Aerial: { eye: [30, 38, 44], target: [0, 7.5, 0], fov: 36 }
	},
	trapezoid: {
		Hero: { eye: [38, 9, 50], target: [0, 11.2, 0], fov: 36 },
		'Close-up 10 m': { eye: [17.5, 8.3, 12], target: [9.5, 8.3, 3], fov: 40 }
	},
	stepped: {
		Hero: { eye: [42, 9, 62], target: [0, 15.5, 0], fov: 36 },
		'Close-up 10 m': { eye: [14, 18, 20], target: [5, 12, 5], fov: 40 },
		Aerial: { eye: [42, 50, 56], target: [0, 13, 0], fov: 36 },
		Rear: { eye: [-40, 15, -60], target: [0, 15.5, 0], fov: 36 }
	},
	'podium-tower': {
		Hero: { eye: [48, 9, 74], target: [0, 20, 0], fov: 36 },
		'Close-up 10 m': { eye: [13, 17, 21], target: [3, 12.5, 6], fov: 40 },
		Aerial: { eye: [54, 72, 78], target: [0, 21, 0], fov: 36 },
		Rear: { eye: [-46, 14, -72], target: [0, 20, 0], fov: 36 }
	},
	pyramid: {
		Hero: { eye: [34, 7, 52], target: [0, 10.4, 0], fov: 36 },
		'Close-up 10 m': { eye: [9, 8.3, 19.5], target: [3, 7.6, 9], fov: 40 },
		Aerial: { eye: [34, 38, 46], target: [0, 8.5, 0], fov: 35 }
	},
	'street-row': {
		Hero: streetRowPose,
		Aerial: { eye: [28, 28, 55], target: [0, 8, 0], fov: 36 },
		Rear: { eye: [-15, 6, -57], target: [0, 8, 0], fov: 35 }
	}
};

/** Reframes the viewport using a study-specific pose, in meters and degrees. */
export function frameBrutalist(
	{ camera, controls }: Pick<CityTemplate, 'camera' | 'controls'>,
	volume: StudyVolume,
	view: CameraName
): void {
	const campus = volume === 'campus-100';
	const pose = campus
		? campusPoses[view === 'Campus Street' ? view : 'Campus Overview']
		: singlePose(volume, view);
	camera.position.fromArray(pose.eye);
	camera.fov = pose.fov;
	camera.far = campus ? 950 : 400;
	camera.updateProjectionMatrix();
	controls.target.fromArray(pose.target);
	controls.update();
}

function singlePose(volume: StudyVolume, view: CameraName): StudyPose {
	if (view === 'Campus Overview' || view === 'Campus Street') view = 'Hero';
	return volumePoses[volume]?.[view] ?? blockPoses[view];
}
