import type { AnchorType, DesignerObject, PathAnchor, Point } from '@/app/designer/types'

/**
 * Evaluates a cubic Bézier curve at parameter t in [0, 1].
 * B(t) = (1-t)^3 P0 + 3(1-t)^2 t P1 + 3(1-t) t^2 P2 + t^3 P3
 */
export function evaluateCubicBezier(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
    const mt = 1 - t
    const mt2 = mt * mt
    const mt3 = mt2 * mt
    const t2 = t * t
    const t3 = t2 * t

    return {
        x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
        y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y
    }
}

/**
 * Splits a cubic Bézier curve at parameter t into two cubic curves using De Casteljau's algorithm.
 * Guarantees 100% curve preservation when inserting an anchor point.
 */
export function splitCubicBezier(
    p0: Point,
    p1: Point,
    p2: Point,
    p3: Point,
    t: number
): {
    left: [Point, Point, Point, Point]
    right: [Point, Point, Point, Point]
} {
    const q0 = { x: (1 - t) * p0.x + t * p1.x, y: (1 - t) * p0.y + t * p1.y }
    const q1 = { x: (1 - t) * p1.x + t * p2.x, y: (1 - t) * p1.y + t * p2.y }
    const q2 = { x: (1 - t) * p2.x + t * p3.x, y: (1 - t) * p2.y + t * p3.y }

    const r0 = { x: (1 - t) * q0.x + t * q1.x, y: (1 - t) * q0.y + t * q1.y }
    const r1 = { x: (1 - t) * q1.x + t * q2.x, y: (1 - t) * q1.y + t * q2.y }

    const s0 = { x: (1 - t) * r0.x + t * r1.x, y: (1 - t) * r0.y + t * r1.y }

    return {
        left: [p0, q0, r0, s0],
        right: [s0, r1, q2, p3]
    }
}

/**
 * Calculates distance from a point to a cubic Bézier segment, and the closest parameter t.
 */
export function distanceToCubicBezier(
    point: Point,
    p0: Point,
    p1: Point,
    p2: Point,
    p3: Point,
    samples = 24
): { distance: number; t: number; point: Point } {
    let bestDist = Number.POSITIVE_INFINITY
    let bestT = 0
    let bestPt = p0

    for (let i = 0; i <= samples; i += 1) {
        const t = i / samples
        const pt = evaluateCubicBezier(p0, p1, p2, p3, t)
        const dist = Math.hypot(point.x - pt.x, point.y - pt.y)
        if (dist < bestDist) {
            bestDist = dist
            bestT = t
            bestPt = pt
        }
    }

    // Refine around bestT
    const step = 1 / (samples * 2)
    const tMin = Math.max(0, bestT - step)
    const tMax = Math.min(1, bestT + step)
    for (let i = 0; i <= 10; i += 1) {
        const t = tMin + (tMax - tMin) * (i / 10)
        const pt = evaluateCubicBezier(p0, p1, p2, p3, t)
        const dist = Math.hypot(point.x - pt.x, point.y - pt.y)
        if (dist < bestDist) {
            bestDist = dist
            bestT = t
            bestPt = pt
        }
    }

    return { distance: bestDist, t: bestT, point: bestPt }
}

/**
 * Applies anchor type constraints when dragging a control handle.
 */
export function applyAnchorHandleConstraints(
    anchor: PathAnchor,
    dragged: 'in' | 'out'
): void {
    if (anchor.type === 'corner') {
        // In corner mode, handles move completely independently
        return
    }

    const draggedHandle = dragged === 'out' ? anchor.handleOut : anchor.handleIn
    if (!draggedHandle) return

    const len = Math.hypot(draggedHandle.x, draggedHandle.y)
    if (len === 0) return

    const oppositeKey = dragged === 'out' ? 'handleIn' : 'handleOut'
    const oppositeHandle = anchor[oppositeKey]

    if (anchor.type === 'symmetric') {
        // Opposite handle is strictly mirrored with equal length
        anchor[oppositeKey] = {
            x: -draggedHandle.x,
            y: -draggedHandle.y
        }
        return
    }

    if (anchor.type === 'smooth') {
        // Opposite handle shares tangent direction, but preserves its own length
        const oppLen = oppositeHandle ? Math.hypot(oppositeHandle.x, oppositeHandle.y) : len
        const currentOppLen = oppLen === 0 ? len : oppLen
        const dirX = -draggedHandle.x / len
        const dirY = -draggedHandle.y / len

        anchor[oppositeKey] = {
            x: dirX * currentOppLen,
            y: dirY * currentOppLen
        }
    }
}

/**
 * Converts an anchor's type (corner, smooth, symmetric) preserving existing curvature as closely as possible.
 */
export function convertAnchorType(anchor: PathAnchor, newType: AnchorType): PathAnchor {
    const updated: PathAnchor = {
        ...anchor,
        type: newType,
        handleIn: anchor.handleIn ? { ...anchor.handleIn } : null,
        handleOut: anchor.handleOut ? { ...anchor.handleOut } : null
    }

    if (newType === 'corner') {
        return updated
    }

    // If only one handle exists, create opposite handle for smooth/symmetric
    if (!updated.handleIn && updated.handleOut) {
        updated.handleIn = { x: -updated.handleOut.x, y: -updated.handleOut.y }
    } else if (updated.handleIn && !updated.handleOut) {
        updated.handleOut = { x: -updated.handleIn.x, y: -updated.handleIn.y }
    } else if (!updated.handleIn && !updated.handleOut) {
        // Create small default tangent handles
        updated.handleIn = { x: -20, y: 0 }
        updated.handleOut = { x: 20, y: 0 }
    }

    if (newType === 'symmetric') {
        if (updated.handleOut) {
            applyAnchorHandleConstraints(updated, 'out')
        }
    } else if (newType === 'smooth') {
        if (updated.handleOut && updated.handleIn) {
            const inLen = Math.hypot(updated.handleIn.x, updated.handleIn.y)
            const outLen = Math.hypot(updated.handleOut.x, updated.handleOut.y)
            const outDir = {
                x: updated.handleOut.x / (outLen || 1),
                y: updated.handleOut.y / (outLen || 1)
            }
            updated.handleIn = {
                x: -outDir.x * (inLen || 20),
                y: -outDir.y * (inLen || 20)
            }
        }
    }

    return updated
}

/**
 * Ensures an object has structured PathAnchors.
 * Converts legacy `points: Point[]` to `PathAnchor[]` if needed.
 */
export function ensureAnchors(object: DesignerObject): PathAnchor[] {
    if (object.anchors && object.anchors.length > 0) {
        return object.anchors
    }

    if (!object.points || object.points.length === 0) {
        return []
    }

    const isSmoothCurve = object.kind === 'curve'
    const anchors: PathAnchor[] = object.points.map((pt, i) => {
        let handleIn: Point | null = null
        let handleOut: Point | null = null

        if (isSmoothCurve && object.points.length > 1) {
            const prev = object.points[Math.max(0, i - 1)]
            const next = object.points[Math.min(object.points.length - 1, i + 1)]
            const dx = (next.x - prev.x) / 3
            const dy = (next.y - prev.y) / 3
            handleIn = i > 0 ? { x: -dx, y: -dy } : null
            handleOut = i < object.points.length - 1 ? { x: dx, y: dy } : null
        }

        return {
            id: `a_${object.id}_${i}`,
            x: pt.x,
            y: pt.y,
            type: isSmoothCurve ? 'smooth' : 'corner',
            handleIn,
            handleOut
        }
    })

    object.anchors = anchors
    return anchors
}

/**
 * Generates an SVG path `d` attribute string from PathAnchors.
 * Properly constructs cubic Bézier curves (C) and straight lines (L).
 */
export function pathAnchorsToSvgPath(anchors: PathAnchor[], closed = false): string {
    if (!anchors || anchors.length === 0) return ''
    if (anchors.length === 1) return `M ${anchors[0].x} ${anchors[0].y}`

    let d = `M ${Math.round(anchors[0].x * 10) / 10} ${Math.round(anchors[0].y * 10) / 10}`

    for (let i = 1; i < anchors.length; i += 1) {
        const prev = anchors[i - 1]
        const curr = anchors[i]

        const hasOut = prev.handleOut && (prev.handleOut.x !== 0 || prev.handleOut.y !== 0)
        const hasIn = curr.handleIn && (curr.handleIn.x !== 0 || curr.handleIn.y !== 0)

        if (hasOut || hasIn) {
            const cp1x = Math.round((prev.x + (prev.handleOut?.x || 0)) * 10) / 10
            const cp1y = Math.round((prev.y + (prev.handleOut?.y || 0)) * 10) / 10
            const cp2x = Math.round((curr.x + (curr.handleIn?.x || 0)) * 10) / 10
            const cp2y = Math.round((curr.y + (curr.handleIn?.y || 0)) * 10) / 10
            const endX = Math.round(curr.x * 10) / 10
            const endY = Math.round(curr.y * 10) / 10

            d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${endX} ${endY}`
        } else {
            d += ` L ${Math.round(curr.x * 10) / 10} ${Math.round(curr.y * 10) / 10}`
        }
    }

    if (closed && anchors.length >= 3) {
        const prev = anchors[anchors.length - 1]
        const first = anchors[0]
        const hasOut = prev.handleOut && (prev.handleOut.x !== 0 || prev.handleOut.y !== 0)
        const hasIn = first.handleIn && (first.handleIn.x !== 0 || first.handleIn.y !== 0)

        if (hasOut || hasIn) {
            const cp1x = Math.round((prev.x + (prev.handleOut?.x || 0)) * 10) / 10
            const cp1y = Math.round((prev.y + (prev.handleOut?.y || 0)) * 10) / 10
            const cp2x = Math.round((first.x + (first.handleIn?.x || 0)) * 10) / 10
            const cp2y = Math.round((first.y + (first.handleIn?.y || 0)) * 10) / 10
            const endX = Math.round(first.x * 10) / 10
            const endY = Math.round(first.y * 10) / 10
            d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${endX} ${endY} Z`
        } else {
            d += ' Z'
        }
    }

    return d
}

/**
 * Inserts a new anchor into a Bézier path preserving the exact curve geometry via De Casteljau subdivision.
 */
export function insertAnchorIntoBezierPath(
    anchors: PathAnchor[],
    localPoint: Point,
    closed = false
): { anchors: PathAnchor[]; index: number } {
    if (anchors.length < 2) {
        const newAnchor: PathAnchor = {
            id: `a_${Date.now()}_${anchors.length}`,
            x: localPoint.x,
            y: localPoint.y,
            type: 'corner',
            handleIn: null,
            handleOut: null
        }
        return { anchors: [...anchors, newAnchor], index: anchors.length }
    }

    let bestSegmentIndex = 0
    let bestT = 0.5
    let bestDist = Number.POSITIVE_INFINITY
    let bestPt = localPoint

    const segmentCount = closed ? anchors.length : anchors.length - 1
    for (let i = 0; i < segmentCount; i += 1) {
        const p0 = anchors[i]
        const p3 = anchors[(i + 1) % anchors.length]
        const p1 = { x: p0.x + (p0.handleOut?.x || 0), y: p0.y + (p0.handleOut?.y || 0) }
        const p2 = { x: p3.x + (p3.handleIn?.x || 0), y: p3.y + (p3.handleIn?.y || 0) }

        const result = distanceToCubicBezier(localPoint, p0, p1, p2, p3)
        if (result.distance < bestDist) {
            bestDist = result.distance
            bestSegmentIndex = i
            bestT = result.t
            bestPt = result.point
        }
    }

    const p0 = anchors[bestSegmentIndex]
    const nextIdx = (bestSegmentIndex + 1) % anchors.length
    const p3 = anchors[nextIdx]

    const p1 = { x: p0.x + (p0.handleOut?.x || 0), y: p0.y + (p0.handleOut?.y || 0) }
    const p2 = { x: p3.x + (p3.handleIn?.x || 0), y: p3.y + (p3.handleIn?.y || 0) }

    // Split segment at bestT
    const { left, right } = splitCubicBezier(p0, p1, p2, p3, bestT)

    const updated = [...anchors]

    // Update start anchor's handleOut
    updated[bestSegmentIndex] = {
        ...p0,
        handleOut: { x: left[1].x - p0.x, y: left[1].y - p0.y }
    }

    // Update end anchor's handleIn
    updated[nextIdx] = {
        ...p3,
        handleIn: { x: right[2].x - p3.x, y: right[2].y - p3.y }
    }

    // Insert new intermediate anchor
    const insertedAnchor: PathAnchor = {
        id: `a_${Date.now()}_split`,
        x: bestPt.x,
        y: bestPt.y,
        type: p0.type === 'corner' && p3.type === 'corner' ? 'corner' : 'smooth',
        handleIn: { x: left[2].x - bestPt.x, y: left[2].y - bestPt.y },
        handleOut: { x: right[1].x - bestPt.x, y: right[1].y - bestPt.y }
    }

    const insertPosition = bestSegmentIndex + 1
    updated.splice(insertPosition, 0, insertedAnchor)

    return { anchors: updated, index: insertPosition }
}

/**
 * Removes an anchor from the path while maintaining smooth connection between neighbors.
 */
export function removeAnchorFromBezierPath(
    anchors: PathAnchor[],
    index: number,
    closed = false
): PathAnchor[] {
    if (anchors.length <= 2) return anchors

    const updated = [...anchors]
    const prevIdx = index === 0 ? (closed ? anchors.length - 1 : 0) : index - 1
    const nextIdx = (index + 1) % anchors.length

    const prev = anchors[prevIdx]
    const next = anchors[nextIdx]

    // Smooth tangent vector between prev and next
    const chordX = next.x - prev.x
    const chordY = next.y - prev.y
    const chordLen = Math.hypot(chordX, chordY)

    if (chordLen > 0) {
        if (prev.handleOut) {
            const len = Math.hypot(prev.handleOut.x, prev.handleOut.y)
            prev.handleOut = {
                x: (chordX / chordLen) * len,
                y: (chordY / chordLen) * len
            }
        }
        if (next.handleIn) {
            const len = Math.hypot(next.handleIn.x, next.handleIn.y)
            next.handleIn = {
                x: -(chordX / chordLen) * len,
                y: -(chordY / chordLen) * len
            }
        }
    }

    updated.splice(index, 1)
    return updated
}
