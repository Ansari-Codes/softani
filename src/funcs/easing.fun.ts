import type { Interpolation } from '@/app/animator/types'

/**
 * Linear easing: constant speed.
 * E(t) = t
 */
export function easeLinear(t: number): number {
    return t
}

/**
 * Quadratic Ease-In: starts slow, accelerates toward the end.
 * E(t) = t^2
 */
export function easeIn(t: number): number {
    return t * t
}

/**
 * Quadratic Ease-Out: starts fast, decelerates toward the end.
 * E(t) = 1 - (1 - t)^2
 */
export function easeOut(t: number): number {
    const inv = 1 - t
    return 1 - inv * inv
}

/**
 * Cubic Ease-In-Out (smoothstep): slow start, fast middle, slow end.
 * E(t) = 3t^2 - 2t^3
 */
export function easeInOut(t: number): number {
    return 3 * t * t - 2 * t * t * t
}

/**
 * Hold interpolation: holds first state until destination is reached.
 * E(t) = 0 for t < 1, 1 for t >= 1
 */
export function easeHold(t: number): number {
    return t >= 1 ? 1 : 0
}

/**
 * Applies the easing curve corresponding to the given Interpolation mode.
 * Input t is normalized between 0 and 1.
 */
export function applyEasing(mode: Interpolation, t: number): number {
    const clamped = Math.max(0, Math.min(1, t))
    switch (mode) {
        case 'ease-in':
            return easeIn(clamped)
        case 'ease-out':
            return easeOut(clamped)
        case 'ease-in-out':
            return easeInOut(clamped)
        case 'hold':
            return easeHold(clamped)
        case 'linear':
        default:
            return easeLinear(clamped)
    }
}
