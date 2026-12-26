/** Principal stress direction shared by isostatic ribbons and trabecular fields. */

/** Angle of the first principal family at a point of the wall, in radians from the horizontal. */
export function stressDirection(
	{
		width,
		head,
		radius
	}: { readonly width: number; readonly head: number; readonly radius?: number },
	x: number,
	y: number
): number {
	const arm = Math.max(0, head - y);
	const half = width / 2;
	const eta = Math.max(-1, Math.min(1, x / half - 1));
	const angle = radius
		? tubeAngle(radius, (x - half) / radius, arm)
		: Math.atan2(2 * (1 - eta ** 2) * half, arm * eta) / 2;
	return Math.PI / 2 - angle;
}

function tubeAngle(radius: number, transverse: number, arm: number): number {
	const phi = Math.PI / 2 + transverse;
	return Math.atan2(4 * radius * Math.sin(phi), arm * Math.cos(phi)) / 2;
}
