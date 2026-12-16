/** Construction options, frame measurements and defaults shared by CityRenderer and its stage. */

import { defaults as blockDefaults } from './placeholder-blocks.ts';

/** Sizing, canvas ownership and streaming settings at renderer construction. */
export interface CityRendererOptions {
	/** Streaming radius in meters. Zero or null (default) selects the finite terrain crop. */
	readonly horizon?: number | null;
	/** Caller-owned canvas. If omitted, the renderer creates one. */
	readonly canvas?: HTMLCanvasElement;
	/** Initial sizing reference and mount target for a created canvas. */
	readonly container?: HTMLElement;
	/** Enables multisampling at construction. Defaults to true. */
	readonly antialias?: boolean;
	/** Device pixels per CSS pixel. Automatic selection is capped at two. */
	readonly pixelRatio?: number;
}

/** Measurements of the most recently submitted frame. */
export interface RenderStats {
	/** Draw calls submitted in the last frame. */
	readonly drawCalls: number;
	/** CPU milliseconds spent synchronizing and submitting the frame, excluding GPU completion. */
	readonly frameMs: number;
}

/** Pixel ratio cap, fallback CSS pixels, exposure multiplier and fog distances in meters. */
export const defaults = {
	maxPixelRatio: 2,
	canvasWidth: 800,
	canvasHeight: 600,
	exposure: 1.05,
	fogNear: 70,
	fogFar: 180,
	blocks: blockDefaults.layout
} as const;
