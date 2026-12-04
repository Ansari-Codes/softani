import type { DesignerObject, Point } from '@/app/designer/types'
import type { SceneBackgroundFit, SceneCameraState } from '@/app/animator/types'
import { pathAnchorsToSvgPath } from './bezier.fun'
import { getWorldMatrix, matrixToSvgTransform } from './hierarchy.fun'

/**
 * Builds SVG transform string with origin at the customizable pivot of the object.
 * Default pivot is (0.5, 0.5) = center.
 */
export function svgTransform(object: DesignerObject): string {
    const pivotX = object.pivotX !== undefined ? object.pivotX : 0.5
    const pivotY = object.pivotY !== undefined ? object.pivotY : 0.5

    const px = object.width * pivotX
    const py = object.height * pivotY

    return `translate(${object.x} ${object.y}) translate(${px} ${py}) rotate(${object.rotation}) scale(${object.scaleX} ${object.scaleY}) translate(${-px} ${-py})`
}

/**
 * Builds world-space SVG `matrix(...)` transform when hierarchical transform mode is enabled
 * (parent-local coordinates), or standard local `svgTransform` when coordinates are already resolved to world space.
 */
export function worldSvgTransform(
    object: DesignerObject,
    allObjects: DesignerObject[],
    hierarchical = false
): string {
    if (!hierarchical) {
        return svgTransform(object)
    }
    return matrixToSvgTransform(getWorldMatrix(object, allObjects))
}

/**
 * Generates an SVG path `d` string with smooth cubic Bézier curves through points.
 */
export function curvePathD(points: Point[]): string {
    if (points.length < 2) return ''
    if (points.length === 2) {
        return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`
    }

    let path = `M ${points[0].x} ${points[0].y}`
    for (let i = 0; i < points.length - 1; i += 1) {
        const prev = points[Math.max(0, i - 1)]
        const curr = points[i]
        const next = points[i + 1]
        const afterNext = points[Math.min(points.length - 1, i + 2)]

        const cp1x = curr.x + (next.x - prev.x) / 6
        const cp1y = curr.y + (next.y - prev.y) / 6
        const cp2x = next.x - (afterNext.x - curr.x) / 6
        const cp2y = next.y - (afterNext.y - curr.y) / 6

        path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${next.x} ${next.y}`
    }
    return path
}

/**
 * Converts array of Points to SVG `points` attribute string "x,y x,y ...".
 */
export function pointsToString(points: Point[]): string {
    return points.map(p => `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join(' ')
}

/**
 * Renders an object's vector geometry to SVG path `d` string.
 * Supports structured PathAnchors with cubic Béziers, falling back to legacy curve/points.
 */
export function renderObjectPathD(object: DesignerObject): string {
    if (object.anchors && object.anchors.length > 0) {
        const isClosed = object.closed ?? (object.kind === 'polygon' || object.kind === 'star')
        return pathAnchorsToSvgPath(object.anchors, isClosed)
    }

    if (object.points && object.points.length > 0) {
        if (object.kind === 'curve') {
            return curvePathD(object.points)
        }
        if (object.kind === 'polygon' || object.kind === 'star') {
            return `M ${object.points.map(p => `${p.x} ${p.y}`).join(' L ')} Z`
        }
        return `M ${object.points.map(p => `${p.x} ${p.y}`).join(' L ')}`
    }

    return ''
}

/**
 * Resolves paint attribute ('none', solid color, or gradient url with optional SVG defs prefix).
 */
export function paintValue(object: DesignerObject, type: 'fill' | 'stroke', idPrefix = ''): string {
    const mode = type === 'fill' ? object.fillMode : object.strokeMode
    if (mode === 'none') return 'none'
    if (mode === 'gradient') return `url(#${idPrefix}${object.id}-${type}-gradient)`
    return type === 'fill' ? object.fill : object.stroke
}

/**
 * Calculates SVG linearGradient x1, y1, x2, y2 from angle in degrees.
 */
export function getLinearGradientCoordinates(angleDeg = 45): {
    x1: string
    y1: string
    x2: string
    y2: string
} {
    const rad = ((angleDeg - 90) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)

    const x1 = Math.round(50 - 50 * cos)
    const y1 = Math.round(50 - 50 * sin)
    const x2 = Math.round(50 + 50 * cos)
    const y2 = Math.round(50 + 50 * sin)

    return {
        x1: `${x1}%`,
        y1: `${y1}%`,
        x2: `${x2}%`,
        y2: `${y2}%`
    }
}

/**
 * Computes background grid style according to zoom factor and pan offset.
 */
export function gridBackgroundStyle(zoom: number, offset?: Point): Record<string, string> {
    const size = Math.max(8, Math.min(48, 24 * zoom))
    const ox = offset ? offset.x : 0
    const oy = offset ? offset.y : 0
    return {
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${ox}px ${oy}px`
    }
}

/**
 * Safe XML escaping for SVG attributes and text contents.
 */
export function escapeXml(str: string): string {
    return str.replace(/[&<>"']/g, c => {
        switch (c) {
            case '&': return '&amp;'
            case '<': return '&lt;'
            case '>': return '&gt;'
            case '"': return '&quot;'
            case "'": return '&apos;'
            default: return c
        }
    })
}

/**
 * Returns true if the camera state represents an identity transform (no pan, zoom=1, rotation=0).
 */
export function isCameraIdentity(camera?: SceneCameraState | null): boolean {
    if (!camera) return true
    const zoom = camera.zoom || 1
    return (
        Math.abs(camera.x || 0) < 0.0001 &&
        Math.abs(camera.y || 0) < 0.0001 &&
        Math.abs(zoom - 1) < 0.0001 &&
        Math.abs(camera.rotation || 0) < 0.0001
    )
}

/**
 * SVG transform applied to scene content when viewed or rendered through a SceneCameraState.
 * Maps world (xw, yw) into stage/camera-viewport coordinates around stage center (cx, cy):
 * p_cam = T(cx, cy) * S(zoom) * R(-rot) * T(-cx - camera.x, -cy - camera.y) * p_world
 */
export function cameraContentSvgTransform(
    camera: SceneCameraState,
    stageWidth: number,
    stageHeight: number
): string {
    const cx = stageWidth / 2
    const cy = stageHeight / 2
    const zoom = Math.max(0.05, camera.zoom || 1)
    const rot = camera.rotation || 0
    const x = camera.x || 0
    const y = camera.y || 0

    return `translate(${cx} ${cy}) scale(${zoom}) rotate(${-rot}) translate(${-cx - x} ${-cy - y})`
}

/**
 * SVG transform for drawing the camera viewport frame overlay in world space.
 */
export function cameraFrameOverlaySvgTransform(
    camera: SceneCameraState,
    stageWidth: number,
    stageHeight: number
): string {
    const cx = stageWidth / 2
    const cy = stageHeight / 2
    const zoom = Math.max(0.05, camera.zoom || 1)
    const rot = camera.rotation || 0
    const x = camera.x || 0
    const y = camera.y || 0

    return `translate(${cx + x} ${cy + y}) rotate(${rot}) scale(${1 / zoom}) translate(${-cx} ${-cy})`
}

/**
 * Maps SceneBackgroundFit to SVG preserveAspectRatio attribute value.
 */
export function backgroundFitToPreserveAspectRatio(fit: SceneBackgroundFit = 'cover'): string {
    switch (fit) {
        case 'cover':
            return 'xMidYMid slice'
        case 'contain':
            return 'xMidYMid meet'
        case 'stretch':
            return 'none'
        case 'native':
        default:
            return 'xMinYMin meet'
    }
}
