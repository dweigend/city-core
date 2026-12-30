/** Runs simulations in fixed time steps, so motion is independent of the frame rate. */

import type { WindField } from './wind-field.ts';

/** Time stepping of one simulation. */
export interface ClockOptions {
	readonly stepsPerSecond: number;
	/** Most steps per frame. Longer pauses are dropped. */
	readonly maxSteps: number;
	/** Movement below which a simulation without wind counts as settled. */
	readonly restMovement: number;
}

/** Counts the steps of one simulation and lets it sleep once it has settled without wind. */
export class FixedStepClock {
	/** Duration of one step in seconds. */
	readonly stepSeconds: number;
	private readonly maxSteps: number;
	private readonly restMovement: number;
	private remainder = 0;
	private count = 0;
	private isSettled = false;

	/** Creates a clock at time zero. */
	constructor({ stepsPerSecond, maxSteps, restMovement }: ClockOptions) {
		this.stepSeconds = 1 / stepsPerSecond;
		this.maxSteps = maxSteps;
		this.restMovement = restMovement;
	}

	/** Simulated seconds at the end of the current step. */
	get seconds(): number {
		return this.count * this.stepSeconds;
	}

	/**
	 * Adds a frame and runs all due steps.
	 *
	 * @param frameSeconds - Duration of the frame, at least zero.
	 * @param step - Advances the simulation by `stepSeconds` and returns its remaining movement.
	 * @returns Whether at least one step ran.
	 */
	run(frameSeconds: number, wind: WindField, step: (wind: WindField) => number): boolean {
		if (!Number.isFinite(frameSeconds) || frameSeconds < 0) {
			throw new RangeError('frame time must be a finite number of seconds >= 0');
		}
		const isCalm = wind.strength === 0;
		if (isCalm && this.isSettled) return false;
		this.remainder += Math.min(this.maxSteps, frameSeconds / this.stepSeconds);
		// Rounding keeps the step count even when frame times jitter around a multiple.
		const steps = Math.round(this.remainder);
		this.remainder -= steps;
		let movement = Infinity;
		for (let i = 0; i < steps; i++) {
			this.count++;
			movement = step(wind);
		}
		this.isSettled = isCalm && movement < this.restMovement;
		return steps > 0;
	}

	/** Returns to time zero and wakes the simulation up. */
	reset(): void {
		this.remainder = 0;
		this.count = 0;
		this.isSettled = false;
	}
}
