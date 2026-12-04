import type { PathAnchor, PathQuality, Point } from '@/app/designer/types'

/**
 * Filters out raw pointer points that are closer than minDistance to avoid dense clustering.
 */
export function filterClosePoints(points: Point[], minDistance: number): Point[] {
    if (points.length <= 2) return [...points]

    const filtered: Point[] = [points[0]]
    let last = points[0]

    for (let i = 1; i < points.length; i += 1) {
        const curr = points[i]
        const dist = Math.hypot(curr.x - last.x, curr.y - last.y)
        if (dist >= minDistance || i === points.length - 1) {
            filtered.push(curr)
            last = curr
        }
    }

    return filtered
}

/**
 * Calculates perpendicular distance from point p to segment (a -> b).
 */
function perpendicularDistance(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy

    if (lenSq === 0) {
        return Math.hypot(p.x - a.x, p.y - a.y)
    }

    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
    const projX = a.x + t * dx
    const projY = a.y + t * dy

    return Math.hypot(p.x - projX, p.y - projY)
}

/**
 * Ramer-Douglas-Peucker (RDP) algorithm for reducing points while preserving curve morphology.
 */
export function simplifyRdp(points: Point[], epsilon: number): Point[] {
    if (points.length <= 2) return [...points]

    let maxDist = 0
    let index = 0

    const first = points[0]
    const last = points[points.length - 1]

    for (let i = 1; i < points.length - 1; i += 1) {
        const dist = perpendicularDistance(points[i], first, last)
        if (dist > maxDist) {
            maxDist = dist
            index = i
        }
    }

    if (maxDist > epsilon) {
        const left = simplifyRdp(points.slice(0, index + 1), epsilon)
        const right = simplifyRdp(points.slice(index), epsilon)
        return [...left.slice(0, left.length - 1), ...right]
    }

    return [first, last]
}

/**
 * Detects sharp intentional corners based on vector angle divergence.
 */
export function detectCornerIndices(points: Point[], angleThresholdDeg = 48): Set<number> {
    const cornerIndices = new Set<number>()
    if (points.length < 3) return cornerIndices

    const thresholdRad = (angleThresholdDeg * Math.PI) / 180

    for (let i = 1; i < points.length - 1; i += 1) {
        const prev = points[i - 1]
        const curr = points[i]
        const next = points[i + 1]

        const v1 = { x: curr.x - prev.x, y: curr.y - prev.y }
        const v2 = { x: next.x - curr.x, y: next.y - curr.y }

        const len1 = Math.hypot(v1.x, v1.y)
        const len2 = Math.hypot(v2.x, v2.y)

        if (len1 === 0 || len2 === 0) continue

        // Dot product to get angle between incoming and outgoing directions
        const dot = (v1.x * v2.x + v1.y * v2.y) / (len1 * len2)
        const clampedDot = Math.max(-1, Math.min(1, dot))
        const turnAngle = Math.acos(clampedDot)

        if (turnAngle >= thresholdRad) {
            cornerIndices.add(i)
        }
    }

    return cornerIndices
}

/**
 * Fits smooth Bézier control handles to simplified points.
 * Creates smooth anchors for gentle curves and corner anchors at intentional corners.
 */
export function fitBezierAnchors(
    points: Point[],
    corners: Set<number>,
    isClosed = false
): PathAnchor[] {
    const n = points.length
    if (n === 0) return []
    if (n === 1) {
        return [{
            id: `a_${Date.now()}_0`,
            x: points[0].x,
            y: points[0].y,
            type: 'corner',
            handleIn: null,
            handleOut: null
        }]
    }

    const anchors: PathAnchor[] = []

    for (let i = 0; i < n; i += 1) {
        const curr = points[i]
        const isCorner = corners.has(i) || (!isClosed && (i === 0 || i === n - 1))

        let handleIn: Point | null = null
        let handleOut: Point | null = null

        if (isCorner) {
            // Corner anchors have independent or null handles
            anchors.push({
                id: `a_${Date.now()}_${i}`,
                x: curr.x,
                y: curr.y,
                type: 'corner',
                handleIn: null,
                handleOut: null
            })
            continue
        }

        // Smooth curve anchor: compute tangent from neighbors
        const prev = points[(i - 1 + n) % n]
        const next = points[(i + 1) % n]

        const tangentX = next.x - prev.x
        const tangentY = next.y - prev.y
        const tangentLen = Math.hypot(tangentX, tangentY)

        if (tangentLen > 0) {
            const dirX = tangentX / tangentLen
            const dirY = tangentY / tangentLen

            const distIn = Math.hypot(curr.x - prev.x, curr.y - prev.y)
            const distOut = Math.hypot(next.x - curr.x, next.y - curr.y)

            // Factor of 0.33 gives natural cubic Bézier curvature
            const handleInLen = distIn * 0.33
            const handleOutLen = distOut * 0.33

            handleIn = {
                x: -dirX * handleInLen,
                y: -dirY * handleInLen
            }
            handleOut = {
                x: dirX * handleOutLen,
                y: dirY * handleOutLen
            }
        }

        anchors.push({
            id: `a_${Date.now()}_${i}`,
            x: curr.x,
            y: curr.y,
            type: 'smooth',
            handleIn,
            handleOut
        })
    }

    return anchors
}

/**
 * Intelligent Freeform Path Optimizer.
 * Transforms a raw mouse/pen stroke of 500+ points into a clean, minimal, editable set of Bézier anchors.
 */
export function optimizeFreeformPath(
    rawPoints: Point[],
    quality: PathQuality = 'balanced',
    isClosed = false
): {
    anchors: PathAnchor[]
    points: Point[]
} {
    if (rawPoints.length <= 2) {
        const fallbackAnchors: PathAnchor[] = rawPoints.map((p, idx) => ({
            id: `a_${Date.now()}_${idx}`,
            x: p.x,
            y: p.y,
            type: 'corner',
            handleIn: null,
            handleOut: null
        }))
        return { anchors: fallbackAnchors, points: [...rawPoints] }
    }

    // Configurable quality tolerances
    let minDistance = 3.5
    let rdpEpsilon = 3.5
    let angleThreshold = 48

    if (quality === 'precise') {
        minDistance = 2.0
        rdpEpsilon = 1.8
        angleThreshold = 40
    } else if (quality === 'simplified') {
        minDistance = 6.5
        rdpEpsilon = 7.0
        angleThreshold = 55
    }

    // 1. Filter out points that are too close
    const filtered = filterClosePoints(rawPoints, minDistance)

    // 2. Simplify using RDP
    const simplified = simplifyRdp(filtered, rdpEpsilon)

    // 3. Detect intentional sharp corners
    const corners = detectCornerIndices(simplified, angleThreshold)

    // 4. Fit smooth Bézier handles
    const anchors = fitBezierAnchors(simplified, corners, isClosed)

    return {
        anchors,
        points: simplified
    }
}
