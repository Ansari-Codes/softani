import type { GradientStop } from '@/app/designer/types'
import type { ObjectAnimatableState } from '@/app/animator/types'

/**
 * Standard scalar linear interpolation.
 */
export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t
}

/**
 * Interpolates angles with shortest angular path wrap-around (-180 to +180 deg).
 * Avoids awkward 360-degree reverse spins when crossing the 0/360 boundary.
 */
export function lerpAngle(a: number, b: number, t: number): number {
    let diff = (b - a) % 360
    if (diff > 180) {
        diff -= 360
    } else if (diff < -180) {
        diff += 360
    }
    return a + diff * t
}

/**
 * Parses a hex color string into [r, g, b] numbers (0-255).
 */
export function hexToRgb(hex: string): [number, number, number] {
    let clean = hex.replace('#', '').trim()
    if (clean.length === 3) {
        clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    }
    const num = parseInt(clean, 16)
    if (isNaN(num)) return [0, 0, 0]
    return [
        (num >> 16) & 255,
        (num >> 8) & 255,
        num & 255
    ]
}

/**
 * Converts [r, g, b] numbers into a standard #RRGGBB uppercase string.
 */
export function rgbToHex(r: number, g: number, b: number): string {
    const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
    const hex = (c: number) => clamp(c).toString(16).padStart(2, '0').toUpperCase()
    return `#${hex(r)}${hex(g)}${hex(b)}`
}

/**
 * Smoothly interpolates between two hex colors in RGB space.
 */
export function lerpColor(colorA: string, colorB: string, t: number): string {
    if (!colorA || !colorB) return colorB || colorA || '#000000'
    if (t <= 0) return colorA
    if (t >= 1) return colorB

    const [r1, g1, b1] = hexToRgb(colorA)
    const [r2, g2, b2] = hexToRgb(colorB)

    return rgbToHex(
        lerp(r1, r2, t),
        lerp(g1, g2, t),
        lerp(b1, b2, t)
    )
}

/**
 * Interpolates gradient color stops.
 */
export function lerpGradientStops(
    stopsA?: GradientStop[],
    stopsB?: GradientStop[],
    t: number = 0
): GradientStop[] | undefined {
    if (!stopsA && !stopsB) return undefined
    if (!stopsA) return stopsB
    if (!stopsB) return stopsA

    const length = Math.max(stopsA.length, stopsB.length)
    const result: GradientStop[] = []

    for (let i = 0; i < length; i += 1) {
        const stopA = stopsA[Math.min(i, stopsA.length - 1)]
        const stopB = stopsB[Math.min(i, stopsB.length - 1)]

        result.push({
            offset: lerp(stopA.offset, stopB.offset, t),
            color: lerpColor(stopA.color, stopB.color, t),
            opacity: stopA.opacity !== undefined && stopB.opacity !== undefined
                ? lerp(stopA.opacity, stopB.opacity, t)
                : stopB.opacity ?? stopA.opacity
        })
    }

    return result
}

/**
 * Interpolates a complete ObjectAnimatableState snapshot.
 * Scalar properties use lerp, angles use lerpAngle, colors use lerpColor,
 * and discrete properties (visible, text) switch at the threshold.
 */
export function interpolateAnimatableState(
    stateA: ObjectAnimatableState,
    stateB: ObjectAnimatableState,
    t: number
): ObjectAnimatableState {
    if (t <= 0) return { ...stateA }
    if (t >= 1) return { ...stateB }

    return {
        x: lerp(stateA.x, stateB.x, t),
        y: lerp(stateA.y, stateB.y, t),
        width: lerp(stateA.width, stateB.width, t),
        height: lerp(stateA.height, stateB.height, t),
        rotation: lerpAngle(stateA.rotation, stateB.rotation, t),
        scaleX: lerp(stateA.scaleX, stateB.scaleX, t),
        scaleY: lerp(stateA.scaleY, stateB.scaleY, t),
        opacity: lerp(stateA.opacity, stateB.opacity, t),
        visible: t < 1 ? stateA.visible : stateB.visible,
        pivotX: stateA.pivotX !== undefined && stateB.pivotX !== undefined
            ? lerp(stateA.pivotX, stateB.pivotX, t)
            : (stateB.pivotX ?? stateA.pivotX),
        pivotY: stateA.pivotY !== undefined && stateB.pivotY !== undefined
            ? lerp(stateA.pivotY, stateB.pivotY, t)
            : (stateB.pivotY ?? stateA.pivotY),
        fillMode: t < 0.5 ? stateA.fillMode : stateB.fillMode,
        fill: stateA.fillMode === 'solid' && stateB.fillMode === 'solid'
            ? lerpColor(stateA.fill, stateB.fill, t)
            : (t < 0.5 ? stateA.fill : stateB.fill),
        gradientAngle: stateA.gradientAngle !== undefined && stateB.gradientAngle !== undefined
            ? lerpAngle(stateA.gradientAngle, stateB.gradientAngle, t)
            : (stateB.gradientAngle ?? stateA.gradientAngle),
        gradientStops: lerpGradientStops(stateA.gradientStops, stateB.gradientStops, t),
        strokeMode: t < 0.5 ? stateA.strokeMode : stateB.strokeMode,
        stroke: stateA.strokeMode === 'solid' && stateB.strokeMode === 'solid'
            ? lerpColor(stateA.stroke, stateB.stroke, t)
            : (t < 0.5 ? stateA.stroke : stateB.stroke),
        strokeWidth: lerp(stateA.strokeWidth, stateB.strokeWidth, t),
        strokeOpacity: stateA.strokeOpacity !== undefined && stateB.strokeOpacity !== undefined
            ? lerp(stateA.strokeOpacity, stateB.strokeOpacity, t)
            : (stateB.strokeOpacity ?? stateA.strokeOpacity),
        strokeDash: t < 0.5 ? stateA.strokeDash : stateB.strokeDash,
        strokeLinecap: t < 0.5 ? stateA.strokeLinecap : stateB.strokeLinecap,
        strokeLinejoin: t < 0.5 ? stateA.strokeLinejoin : stateB.strokeLinejoin,
        radius: lerp(stateA.radius, stateB.radius, t),
        text: t < 0.5 ? stateA.text : stateB.text,
        fontSize: stateA.fontSize !== undefined && stateB.fontSize !== undefined
            ? lerp(stateA.fontSize, stateB.fontSize, t)
            : (stateB.fontSize ?? stateA.fontSize),
        fontFamily: t < 0.5 ? stateA.fontFamily : stateB.fontFamily,
        fontWeight: t < 0.5 ? stateA.fontWeight : stateB.fontWeight,
        textAlign: t < 0.5 ? stateA.textAlign : stateB.textAlign
    }
}
