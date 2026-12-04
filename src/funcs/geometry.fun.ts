import type {
    AlignDirection,
    BoundingBox,
    DesignerObject,
    PathAnchor,
    Point
} from '@/app/designer/types'
import {
    computeWorldBounds,
    getLocalMatrix,
    getObjectParentId,
    getWorldMatrix,
    invertMatrix,
    transformPoint
} from './hierarchy.fun'

/**
 * Computes world-aligned AABB for an object whose own properties are already in world coordinates.
 */
function computeFlatBounds(object: DesignerObject): BoundingBox {
    const m = getLocalMatrix(object)
    const corners = [
        transformPoint(m, { x: 0, y: 0 }),
        transformPoint(m, { x: object.width, y: 0 }),
        transformPoint(m, { x: object.width, y: object.height }),
        transformPoint(m, { x: 0, y: object.height })
    ]
    const xs = corners.map(p => p.x)
    const ys = corners.map(p => p.y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const right = Math.max(...xs)
    const bottom = Math.max(...ys)
    return {
        x: left,
        y: top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top)
    }
}

/**
 * Calculates the bounding box of a DesignerObject.
 * Uses hierarchical world transforms when `hierarchical` is true and objects use `parentId` hierarchy,
 * and evaluates flat/resolved world coordinates cleanly when `hierarchical` is false.
 */
export function computeBounds(
    object: DesignerObject,
    allObjects: DesignerObject[] = [],
    visited: Set<string> = new Set(),
    hierarchical = true
): BoundingBox {
    if (hierarchical && allObjects.length > 0 && object.parentId !== undefined) {
        return computeWorldBounds(object, allObjects, visited)
    }

    if (object.kind !== 'group') {
        if (!hierarchical && (object.rotation || object.scaleX !== 1 || object.scaleY !== 1)) {
            return computeFlatBounds(object)
        }
        return {
            x: object.x,
            y: object.y,
            width: Math.max(1, object.width),
            height: Math.max(1, object.height)
        }
    }

    if (visited.has(object.id)) {
        return {
            x: object.x,
            y: object.y,
            width: Math.max(1, object.width),
            height: Math.max(1, object.height)
        }
    }
    visited.add(object.id)

    const directMembers = allObjects.filter(item => getObjectParentId(item) === object.id)
    if (directMembers.length === 0) {
        return {
            x: object.x,
            y: object.y,
            width: Math.max(1, object.width),
            height: Math.max(1, object.height)
        }
    }

    const memberBounds = directMembers.map(item => computeBounds(item, allObjects, visited, hierarchical))
    const left = Math.min(...memberBounds.map(b => b.x))
    const top = Math.min(...memberBounds.map(b => b.y))
    const right = Math.max(...memberBounds.map(b => b.x + Math.max(1, b.width)))
    const bottom = Math.max(...memberBounds.map(b => b.y + Math.max(1, b.height)))

    return {
        x: left,
        y: top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top)
    }
}

/**
 * Calculates the common bounding box enclosing multiple objects.
 */
export function computeMultiBounds(
    objects: DesignerObject[],
    allObjects: DesignerObject[] = [],
    hierarchical = true
): BoundingBox | null {
    if (objects.length === 0) return null

    const boundsList = objects.map(item => computeBounds(item, allObjects, new Set(), hierarchical))
    const left = Math.min(...boundsList.map(b => b.x))
    const top = Math.min(...boundsList.map(b => b.y))
    const right = Math.max(...boundsList.map(b => b.x + b.width))
    const bottom = Math.max(...boundsList.map(b => b.y + b.height))

    return {
        x: left,
        y: top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top)
    }
}

/**
 * Converts screen client coordinates to canvas world coordinates.
 */
export function screenToWorld(
    screen: Point,
    offset: Point,
    zoom: number
): Point {
    return {
        x: (screen.x - offset.x) / zoom,
        y: (screen.y - offset.y) / zoom
    }
}

/**
 * Converts canvas world coordinates to screen client coordinates.
 */
export function worldToScreen(
    world: Point,
    offset: Point,
    zoom: number
): Point {
    return {
        x: world.x * zoom + offset.x,
        y: world.y * zoom + offset.y
    }
}

/**
 * Maps a scene world-space point into stage/camera-viewport coordinates under an active camera.
 */
export function applyCameraToWorldPoint(
    worldPoint: Point,
    camera: { x: number; y: number; zoom: number; rotation: number },
    stageWidth: number,
    stageHeight: number
): Point {
    const cx = stageWidth / 2
    const cy = stageHeight / 2
    const camZoom = Math.max(0.05, camera.zoom || 1)
    const dx = worldPoint.x - cx - (camera.x || 0)
    const dy = worldPoint.y - cy - (camera.y || 0)
    const rad = (-(camera.rotation || 0) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)

    const rx = dx * cos - dy * sin
    const ry = dx * sin + dy * cos

    return {
        x: rx * camZoom + cx,
        y: ry * camZoom + cy
    }
}

/**
 * Maps a stage-space point displayed under active camera framing back into scene world space.
 */
export function applyInverseCameraToPoint(
    point: Point,
    camera: { x: number; y: number; zoom: number; rotation: number },
    stageWidth: number,
    stageHeight: number
): Point {
    const cx = stageWidth / 2
    const cy = stageHeight / 2
    const camZoom = Math.max(0.05, camera.zoom || 1)
    const dx = (point.x - cx) / camZoom
    const dy = (point.y - cy) / camZoom
    const rad = ((camera.rotation || 0) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)

    return {
        x: dx * cos - dy * sin + cx + (camera.x || 0),
        y: dx * sin + dy * cos + cy + (camera.y || 0)
    }
}

/**
 * Unified forward coordinate pipeline:
 * screenPosition = viewportTransform(cameraTransform(worldPosition))
 */
export function sceneWorldToScreen(
    worldPoint: Point,
    viewportOffset: Point,
    viewportZoom: number,
    camera?: { x: number; y: number; zoom: number; rotation: number } | null,
    stageWidth = 800,
    stageHeight = 600,
    cameraViewEnabled = true
): Point {
    const stagePt = camera && cameraViewEnabled
        ? applyCameraToWorldPoint(worldPoint, camera, stageWidth, stageHeight)
        : worldPoint
    return worldToScreen(stagePt, viewportOffset, viewportZoom)
}

/**
 * Unified inverse coordinate pipeline:
 * worldPosition = inverseCameraTransform(inverseViewportTransform(screenPosition))
 */
export function screenToSceneWorld(
    screenPoint: Point,
    viewportOffset: Point,
    viewportZoom: number,
    camera?: { x: number; y: number; zoom: number; rotation: number } | null,
    stageWidth = 800,
    stageHeight = 600,
    cameraViewEnabled = true
): Point {
    const stagePt = screenToWorld(screenPoint, viewportOffset, viewportZoom)
    return camera && cameraViewEnabled
        ? applyInverseCameraToPoint(stagePt, camera, stageWidth, stageHeight)
        : stagePt
}

/**
 * Transforms a world point into the local coordinate space of a rotated, scaled DesignerObject
 * (accounting for full parent-child world transform when `allObjects` is provided).
 */
export function toLocalPoint(
    object: DesignerObject,
    world: Point,
    allObjects?: DesignerObject[]
): Point {
    if (allObjects && allObjects.length > 0 && object.parentId !== undefined) {
        const worldMat = getWorldMatrix(object, allObjects)
        return transformPoint(invertMatrix(worldMat), world)
    }

    const cx = object.width / 2
    const cy = object.height / 2
    const dx = world.x - object.x - cx
    const dy = world.y - object.y - cy
    const radians = (-object.rotation * Math.PI) / 180
    const scaleX = Math.abs(object.scaleX) < 0.001 ? 0.001 : object.scaleX
    const scaleY = Math.abs(object.scaleY) < 0.001 ? 0.001 : object.scaleY

    return {
        x: (dx * Math.cos(radians) - dy * Math.sin(radians)) / scaleX + cx,
        y: (dx * Math.sin(radians) + dy * Math.cos(radians)) / scaleY + cy
    }
}

/**
 * Transforms a local object coordinate into world coordinates
 * (accounting for full parent-child world transform when `allObjects` is provided).
 */
export function toWorldPoint(
    object: DesignerObject,
    local: Point,
    allObjects?: DesignerObject[]
): Point {
    if (allObjects && allObjects.length > 0 && object.parentId !== undefined) {
        const worldMat = getWorldMatrix(object, allObjects)
        return transformPoint(worldMat, local)
    }

    const cx = object.width / 2
    const cy = object.height / 2
    const scaleX = object.scaleX
    const scaleY = object.scaleY
    const radians = (object.rotation * Math.PI) / 180

    const scaledX = (local.x - cx) * scaleX
    const scaledY = (local.y - cy) * scaleY

    const rotX = scaledX * Math.cos(radians) - scaledY * Math.sin(radians)
    const rotY = scaledX * Math.sin(radians) + scaledY * Math.cos(radians)

    return {
        x: rotX + object.x + cx,
        y: rotY + object.y + cy
    }
}

/**
 * Computes an object's position relative to a reference object's coordinate frame.
 * If reference is null, returns world (x, y).
 */
export function getRelativeCoordinates(
    object: DesignerObject,
    reference: DesignerObject | null
): Point {
    if (!reference || reference.id === object.id) {
        return { x: Math.round(object.x), y: Math.round(object.y) }
    }

    const dx = object.x - reference.x
    const dy = object.y - reference.y

    if (reference.rotation === 0) {
        return { x: Math.round(dx), y: Math.round(dy) }
    }

    const rad = (-reference.rotation * Math.PI) / 180
    const relX = dx * Math.cos(rad) - dy * Math.sin(rad)
    const relY = dx * Math.sin(rad) + dy * Math.cos(rad)

    return { x: Math.round(relX), y: Math.round(relY) }
}

/**
 * Sets an object's position given relative coordinates with respect to a reference object.
 */
export function setFromRelativeCoordinates(
    object: DesignerObject,
    reference: DesignerObject | null,
    relX: number,
    relY: number
): void {
    if (!reference || reference.id === object.id) {
        object.x = relX
        object.y = relY
        return
    }

    if (reference.rotation === 0) {
        object.x = reference.x + relX
        object.y = reference.y + relY
        return
    }

    const rad = (reference.rotation * Math.PI) / 180
    const worldDx = relX * Math.cos(rad) - relY * Math.sin(rad)
    const worldDy = relX * Math.sin(rad) + relY * Math.cos(rad)

    object.x = reference.x + worldDx
    object.y = reference.y + worldDy
}

/**
 * Calculates distance from a point to a line segment.
 */
export function distanceToSegment(
    point: Point,
    start: Point,
    end: Point
): { distance: number; point: Point } {
    const dx = end.x - start.x
    const dy = end.y - start.y
    const lengthSquared = dx * dx + dy * dy

    if (lengthSquared === 0) {
        return {
            distance: Math.hypot(point.x - start.x, point.y - start.y),
            point: { ...start }
        }
    }

    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))
    const projected: Point = {
        x: start.x + t * dx,
        y: start.y + t * dy
    }

    return {
        distance: Math.hypot(point.x - projected.x, point.y - projected.y),
        point: projected
    }
}

/**
 * Inserts a new anchor point into a list of points on the nearest segment.
 */
export function insertAnchorPoint(
    points: Point[],
    local: Point,
    isClosed: boolean
): { index: number; point: Point } {
    if (points.length < 2) {
        return { index: points.length, point: local }
    }

    let bestIndex = points.length
    let bestDistance = Number.POSITIVE_INFINITY
    let bestPoint = local

    const segmentCount = isClosed ? points.length : points.length - 1
    for (let i = 0; i < segmentCount; i += 1) {
        const nextIndex = (i + 1) % points.length
        const result = distanceToSegment(local, points[i], points[nextIndex])
        if (result.distance < bestDistance) {
            bestDistance = result.distance
            bestIndex = nextIndex === 0 ? points.length : nextIndex
            bestPoint = result.point
        }
    }

    return { index: bestIndex, point: bestPoint }
}

/**
 * Normalizes vector path points so they start from (0, 0) and computes bounding width & height.
 */
export function normalizePathGeometry(worldPoints: Point[]): {
    points: Point[]
    width: number
    height: number
    offsetX: number
    offsetY: number
} {
    if (worldPoints.length === 0) {
        return { points: [], width: 10, height: 10, offsetX: 0, offsetY: 0 }
    }

    const left = Math.min(...worldPoints.map(p => p.x))
    const top = Math.min(...worldPoints.map(p => p.y))
    const right = Math.max(...worldPoints.map(p => p.x))
    const bottom = Math.max(...worldPoints.map(p => p.y))

    const width = Math.max(1, right - left)
    const height = Math.max(1, bottom - top)

    const points = worldPoints.map(p => ({
        x: p.x - left,
        y: p.y - top
    }))

    return {
        points,
        width,
        height,
        offsetX: left,
        offsetY: top
    }
}

/**
 * Normalizes a list of PathAnchors to object local space (0,0) and returns updated width/height/offsets.
 */
export function normalizePathAnchors(worldAnchors: PathAnchor[]): {
    anchors: PathAnchor[]
    width: number
    height: number
    offsetX: number
    offsetY: number
} {
    if (worldAnchors.length === 0) {
        return { anchors: [], width: 10, height: 10, offsetX: 0, offsetY: 0 }
    }

    const left = Math.min(...worldAnchors.map(a => a.x))
    const top = Math.min(...worldAnchors.map(a => a.y))
    const right = Math.max(...worldAnchors.map(a => a.x))
    const bottom = Math.max(...worldAnchors.map(a => a.y))

    const width = Math.max(1, right - left)
    const height = Math.max(1, bottom - top)

    const anchors = worldAnchors.map(a => ({
        ...a,
        x: a.x - left,
        y: a.y - top
    }))

    return {
        anchors,
        width,
        height,
        offsetX: left,
        offsetY: top
    }
}

/**
 * Generates regular polygon vertices and anchors for a given number of sides.
 */
export function generatePolygonPoints(width: number, height: number, sides: number): Point[] {
    const pointCount = Math.max(3, Math.min(24, Math.round(sides)))
    const rx = width / 2
    const ry = height / 2

    return Array.from({ length: pointCount }, (_, i) => {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / pointCount
        return {
            x: rx + Math.cos(angle) * rx,
            y: ry + Math.sin(angle) * ry
        }
    })
}

/**
 * Generates regular polygon PathAnchors.
 */
export function generatePolygonAnchors(width: number, height: number, sides: number): PathAnchor[] {
    const pts = generatePolygonPoints(width, height, sides)
    return pts.map((p, i) => ({
        id: `poly_a_${i}`,
        x: p.x,
        y: p.y,
        type: 'corner',
        handleIn: null,
        handleOut: null
    }))
}

/**
 * Generates star points with alternating outer and inner radius.
 */
export function generateStarPoints(
    width: number,
    height: number,
    pointsCount = 5,
    innerRatio = 0.45
): Point[] {
    const totalPoints = pointsCount * 2
    const rx = width / 2
    const ry = height / 2

    return Array.from({ length: totalPoints }, (_, i) => {
        const angle = -Math.PI / 2 + (i * Math.PI) / pointsCount
        const currentRx = i % 2 === 0 ? rx : rx * innerRatio
        const currentRy = i % 2 === 0 ? ry : ry * innerRatio
        return {
            x: rx + Math.cos(angle) * currentRx,
            y: ry + Math.sin(angle) * currentRy
        }
    })
}

/**
 * Generates star PathAnchors.
 */
export function generateStarAnchors(
    width: number,
    height: number,
    pointsCount = 5,
    innerRatio = 0.45
): PathAnchor[] {
    const pts = generateStarPoints(width, height, pointsCount, innerRatio)
    return pts.map((p, i) => ({
        id: `star_a_${i}`,
        x: p.x,
        y: p.y,
        type: 'corner',
        handleIn: null,
        handleOut: null
    }))
}

/**
 * Calculates new X/Y coordinates for aligning multiple objects.
 */
export function calculateAlignmentOffsets(
    objects: DesignerObject[],
    direction: AlignDirection,
    allObjects: DesignerObject[] = []
): Map<string, { x: number; y: number }> {
    const results = new Map<string, { x: number; y: number }>()
    if (objects.length < 2) return results

    const overall = computeMultiBounds(objects, allObjects)
    if (!overall) return results

    if (direction === 'left') {
        for (const obj of objects) {
            results.set(obj.id, { x: overall.x, y: obj.y })
        }
    } else if (direction === 'center-h') {
        const centerX = overall.x + overall.width / 2
        for (const obj of objects) {
            const b = computeBounds(obj, allObjects)
            results.set(obj.id, { x: centerX - b.width / 2, y: obj.y })
        }
    } else if (direction === 'right') {
        const right = overall.x + overall.width
        for (const obj of objects) {
            const b = computeBounds(obj, allObjects)
            results.set(obj.id, { x: right - b.width, y: obj.y })
        }
    } else if (direction === 'top') {
        for (const obj of objects) {
            results.set(obj.id, { x: obj.x, y: overall.y })
        }
    } else if (direction === 'center-v') {
        const centerY = overall.y + overall.height / 2
        for (const obj of objects) {
            const b = computeBounds(obj, allObjects)
            results.set(obj.id, { x: obj.x, y: centerY - b.height / 2 })
        }
    } else if (direction === 'bottom') {
        const bottom = overall.y + overall.height
        for (const obj of objects) {
            const b = computeBounds(obj, allObjects)
            results.set(obj.id, { x: obj.x, y: bottom - b.height })
        }
    } else if (direction === 'distribute-h') {
        const sorted = [...objects].sort((a, b) => a.x - b.x)
        const totalWidths = sorted.reduce((sum, obj) => sum + obj.width, 0)
        const availableGap = (overall.width - totalWidths) / (sorted.length - 1)
        let currentX = overall.x
        for (const obj of sorted) {
            results.set(obj.id, { x: currentX, y: obj.y })
            currentX += obj.width + availableGap
        }
    } else if (direction === 'distribute-v') {
        const sorted = [...objects].sort((a, b) => a.y - b.y)
        const totalHeights = sorted.reduce((sum, obj) => sum + obj.height, 0)
        const availableGap = (overall.height - totalHeights) / (sorted.length - 1)
        let currentY = overall.y
        for (const obj of sorted) {
            results.set(obj.id, { x: obj.x, y: currentY })
            currentY += obj.height + availableGap
        }
    }

    return results
}

/**
 * Aligns selected anchors within a path.
 */
export function alignPathAnchors(
    anchors: PathAnchor[],
    indices: number[],
    direction: AlignDirection
): void {
    if (indices.length < 2) return

    const selected = indices.map(i => anchors[i]).filter(Boolean)
    const minX = Math.min(...selected.map(a => a.x))
    const maxX = Math.max(...selected.map(a => a.x))
    const minY = Math.min(...selected.map(a => a.y))
    const maxY = Math.max(...selected.map(a => a.y))

    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2

    for (const idx of indices) {
        const a = anchors[idx]
        if (!a) continue

        if (direction === 'left') a.x = minX
        else if (direction === 'center-h') a.x = midX
        else if (direction === 'right') a.x = maxX
        else if (direction === 'top') a.y = minY
        else if (direction === 'center-v') a.y = midY
        else if (direction === 'bottom') a.y = maxY
    }
}

/**
 * Distributes selected anchors evenly along horizontal or vertical axis.
 */
export function distributePathAnchors(
    anchors: PathAnchor[],
    indices: number[],
    direction: 'distribute-h' | 'distribute-v'
): void {
    if (indices.length < 3) return

    const selected = indices.map(i => anchors[i]).filter(Boolean)
    const axis = direction === 'distribute-h' ? 'x' : 'y'
    selected.sort((a, b) => a[axis] - b[axis])

    const minVal = selected[0][axis]
    const maxVal = selected[selected.length - 1][axis]
    const step = (maxVal - minVal) / (selected.length - 1)

    selected.forEach((a, idx) => {
        a[axis] = minVal + step * idx
    })
}
