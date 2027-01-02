/** Typed surface of the virtual module `city-template`. script-runner.ts binds it to each run. */

export type { CameraOptions, GroundOptions } from './viewport-camera.ts';
export {
	type CityTemplate,
	type CityTemplateOptions,
	createCityTemplate,
	defaults
} from './viewport-template.ts';
