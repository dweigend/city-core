/**
 * Neutral plain-data port, cross-section, and external link contracts shared across layers.
 * Kept below Paths, City, and Skyways so dependencies always point down (A1) and external
 * simulations such as city-library can consume topology-only refs without world coordinates.
 */

/** World-space 2D coordinate or unit direction in XZ meters. */
export type Vec2 = readonly [number, number];

/** World-space 3D coordinate or unit direction in meters (Y-up). */
export type Vec3 = readonly [number, number, number];

/** Structural role of a spatial docking point. */
export type PortKind = 'door' | 'deck' | 'roof' | 'ground' | 'core';

/** Spatial docking socket derived from a dry street, building facade, terrace, roof, or core. */
export interface Port {
	/** Deterministic stable address `${unit}/${socket}` (A6). */
	readonly key: string;
	/** Owning unit or street key. */
	readonly unit: string;
	/** Structural role of the docking point. */
	readonly kind: PortKind;
	/** Shared world-Y datum floor index. */
	readonly level: number;
	/** Threshold center in world meters (Y-up). */
	readonly point: Vec3;
	/** Outward unit normal in world meters. */
	readonly normal: Vec3;
	/** Clear opening width in meters. */
	readonly width: number;
	/** Clear headroom in meters. */
	readonly headroom: number;
	/** Dry landmass index from Paths, preventing unintentional water crossings. */
	readonly landmass: number;
	/** Optional domain-agnostic tags for external rules or grouping. */
	readonly tags?: readonly string[];
}

/** Topology-only port view without world coordinates for external simulations. */
export type PortRef = Pick<Port, 'key' | 'unit' | 'kind' | 'level'>;

/** Topology-only unit summary without world coordinates for external simulations. */
export interface UnitRef {
	readonly key: string;
	readonly landmass: number;
	readonly tags?: readonly string[];
	readonly ports: readonly PortRef[];
}

/** Ground walking distance in meters between two units without exposing coordinates. */
export interface GroundLink {
	readonly from: string;
	readonly to: string;
	readonly length: number;
}

/** Common 3D path cross-section shared across elevated runs and bridges. */
export interface Section {
	/** Centerline point in world meters (Y-up). */
	readonly point: Vec3;
	/** Unit horizontal normal to the right of travel in XZ. */
	readonly normal: Vec2;
	/** Arc-length station along the run in meters. */
	readonly at: number;
	/** Deck width to the left of center in meters. */
	readonly left: number;
	/** Deck width to the right of center in meters. */
	readonly right: number;
}

/** Smooth chord, local-frame transition adapter, or a feasibility check without geometry. */
export type LinkStrategy = 'chord' | 'adapter' | 'probe';

/** Abstract elevated link requested by a host or external simulation. */
export interface LinkRequest {
	readonly key: string;
	readonly from: string;
	readonly to: string;
	/** Default `'chord'`. */
	readonly strategy?: LinkStrategy;
	readonly width?: number;
	readonly tags?: readonly string[];
}

/** External flow and capacity inputs applied purely as live attributes. */
export interface LinkLoad {
	readonly key: string;
	readonly flow: number;
	readonly capacity: number;
	readonly used: number;
}

/** Stable rejection reason codes returned in LinkReport. */
export type LinkReason =
	| 'water'
	| 'building'
	| 'terrain'
	| 'street-clearance'
	| 'grade'
	| 'span'
	| 'clash'
	| 'port-busy'
	| 'needs-core'
	| 'unknown-port';

/** Spatial feasibility and built-geometry feedback returned for one LinkRequest. */
export interface LinkReport {
	readonly key: string;
	readonly feasible: boolean;
	readonly length?: number;
	readonly rise?: number;
	readonly reason?: LinkReason;
}
