import type {
    AddObjectKind,
    DesignerObject,
    ObjectKind,
    PaintMode,
    PathAnchor,
    Point
} from '@/app/designer/types'
import type { Keyframe, ObjectAnimation } from '@/app/animator/types'
import { captureObjectState } from './animation.fun'
import {
    generatePolygonAnchors,
    generatePolygonPoints,
    generateStarAnchors,
    generateStarPoints
} from './geometry.fun'
import { migrateLegacyGroupsToHierarchy } from './hierarchy.fun'

let idCounter = 0

/**
 * Generates a collision-resistant unique ID with an optional semantic prefix.
 */
export function generateUniqueId(prefix = 'obj'): string {
    idCounter += 1
    const timePart = Date.now().toString(36)
    const randPart = Math.random().toString(36).slice(2, 6)
    return `${prefix}_${timePart}_${idCounter}_${randPart}`
}

/**
 * Deep-clones a single DesignerObject including points, anchors, handles, and gradient stops.
 */
export function cloneDesignerObject(obj: DesignerObject): DesignerObject {
    return {
        ...obj,
        points: obj.points ? obj.points.map(p => ({ ...p })) : [],
        anchors: obj.anchors
            ? obj.anchors.map(a => ({
                ...a,
                handleIn: a.handleIn ? { ...a.handleIn } : null,
                handleOut: a.handleOut ? { ...a.handleOut } : null
            }))
            : undefined,
        gradientStops: obj.gradientStops
            ? obj.gradientStops.map(s => ({ ...s }))
            : undefined
    }
}

/**
 * Deep-clones an array of DesignerObjects.
 */
export function cloneDesignerObjects(objects: DesignerObject[]): DesignerObject[] {
    return objects.map(cloneDesignerObject)
}

/**
 * Clones objects while assigning fresh unique IDs and remapping internal parentId / groupId / relativeTo references.
 */
export function remapObjectsWithNewIds(
    objects: DesignerObject[],
    offsetX = 0,
    offsetY = 0,
    nameSuffix = ''
): { objects: DesignerObject[]; idMap: Map<string, string> } {
    const idMap = new Map<string, string>()
    for (const item of objects) {
        idMap.set(item.id, generateUniqueId(item.kind))
    }

    const cloned = objects.map(item => {
        const nextId = idMap.get(item.id) || generateUniqueId(item.kind)
        const nextParentId = item.parentId ? (idMap.get(item.parentId) ?? null) : (item.parentId === null ? null : undefined)
        const hasMappedParent = Boolean(nextParentId) || Boolean(item.groupId && idMap.has(item.groupId))

        return {
            ...item,
            id: nextId,
            name: nameSuffix ? `${item.name}${nameSuffix}` : item.name,
            x: hasMappedParent ? item.x : item.x + offsetX,
            y: hasMappedParent ? item.y : item.y + offsetY,
            parentId: nextParentId,
            groupId: item.groupId ? (idMap.get(item.groupId) ?? null) : null,
            relativeTo: item.relativeTo ? (idMap.get(item.relativeTo) ?? null) : null,
            points: item.points ? item.points.map(p => ({ ...p })) : [],
            anchors: item.anchors
                ? item.anchors.map((a, aIdx) => ({
                    ...a,
                    id: `a_${nextId}_${aIdx}`,
                    handleIn: a.handleIn ? { ...a.handleIn } : null,
                    handleOut: a.handleOut ? { ...a.handleOut } : null
                }))
                : undefined,
            gradientStops: item.gradientStops
                ? item.gradientStops.map(s => ({ ...s }))
                : undefined
        }
    })

    return { objects: cloned, idMap }
}

/**
 * Collects all recursive descendant object IDs belonging to a parent object or group.
 */
export function getDescendantIds(parentId: string, allObjects: DesignerObject[]): Set<string> {
    const result = new Set<string>()
    const queue = [parentId]
    const visited = new Set<string>([parentId])

    while (queue.length > 0) {
        const currentId = queue.shift()!
        for (const obj of allObjects) {
            const pid = obj.parentId !== undefined ? obj.parentId : obj.groupId
            if (pid === currentId && !visited.has(obj.id)) {
                visited.add(obj.id)
                result.add(obj.id)
                queue.push(obj.id)
            }
        }
    }

    return result
}

/**
 * Base factory for constructing a valid DesignerObject with clean defaults.
 */
export function makeDesignerObject(
    id: string,
    name: string,
    kind: ObjectKind,
    x: number,
    y: number,
    width: number,
    height: number,
    extra: Partial<DesignerObject> = {}
): DesignerObject {
    const isStrokeOnly = ['line', 'curve', 'pen'].includes(kind)
    const isContainerOrMedia = kind === 'group' || kind === 'svg' || kind === 'image'

    return {
        id,
        name,
        kind,
        x,
        y,
        width: Math.max(1, width),
        height: Math.max(1, height),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        pivotX: 0.5,
        pivotY: 0.5,
        fillMode: isStrokeOnly || isContainerOrMedia ? 'none' : 'solid',
        fill: '#59AFFF',
        strokeMode: isContainerOrMedia || kind === 'text' ? 'none' : 'solid',
        stroke: '#2377C8',
        strokeWidth: isContainerOrMedia || kind === 'text' ? 0 : 2,
        strokeOpacity: 1,
        radius: 0,
        hidden: false,
        locked: false,
        groupId: null,
        relativeTo: null,
        closed: ['rect', 'ellipse', 'polygon', 'star'].includes(kind),
        points: [],
        anchors: undefined,
        ...extra
    }
}

/**
 * Creates a ready-to-insert DesignerObject from an AddObjectKind choice centered at the given point.
 */
export function createObjectFromAddKind(
    kind: Exclude<AddObjectKind, 'custom-polygon' | 'custom-pen'>,
    center: Point,
    sides = 5
): DesignerObject {
    const width = kind === 'rect' || kind === 'rounded-rect' ? 120 : kind === 'text' ? 160 : 100
    const height = kind === 'rect' || kind === 'rounded-rect' ? 90 : kind === 'text' ? 36 : 100

    let objectKind: ObjectKind = 'rect'
    let label = 'Rectangle'
    let points: Point[] = []
    let anchors: PathAnchor[] | undefined
    let fillMode: PaintMode = 'solid'
    let strokeMode: PaintMode = 'solid'
    let strokeWidth = 2
    let text = ''
    let radius = 0
    let closed = true

    if (kind === 'rect') {
        objectKind = 'rect'
        label = 'Rectangle'
        radius = 8
    } else if (kind === 'rounded-rect') {
        objectKind = 'rect'
        label = 'Rounded Rect'
        radius = 22
    } else if (kind === 'ellipse') {
        objectKind = 'ellipse'
        label = 'Ellipse'
    } else if (kind === 'triangle') {
        objectKind = 'polygon'
        label = 'Triangle'
        anchors = generatePolygonAnchors(width, height, 3)
        points = generatePolygonPoints(width, height, 3)
    } else if (kind === 'polygon') {
        objectKind = 'polygon'
        label = `Polygon (${sides})`
        anchors = generatePolygonAnchors(width, height, sides)
        points = generatePolygonPoints(width, height, sides)
    } else if (kind === 'star') {
        objectKind = 'star'
        label = `Star (${sides})`
        anchors = generateStarAnchors(width, height, sides, 0.45)
        points = generateStarPoints(width, height, sides, 0.45)
    } else if (kind === 'line') {
        objectKind = 'line'
        label = 'Line'
        fillMode = 'none'
        closed = false
        anchors = [
            { id: 'l_0', x: 0, y: 0, type: 'corner', handleIn: null, handleOut: null },
            { id: 'l_1', x: width, y: height, type: 'corner', handleIn: null, handleOut: null }
        ]
        points = [{ x: 0, y: 0 }, { x: width, y: height }]
    } else if (kind === 'curve' || kind === 'pen' || kind === 'freeform') {
        objectKind = kind === 'curve' ? 'curve' : 'pen'
        label = kind === 'curve' ? 'Curve' : 'Path'
        fillMode = 'none'
        closed = false
        anchors = [
            { id: 'c_0', x: 0, y: height, type: 'smooth', handleIn: null, handleOut: { x: width / 3, y: -height / 2 } },
            { id: 'c_1', x: width, y: height, type: 'smooth', handleIn: { x: -width / 3, y: -height / 2 }, handleOut: null }
        ]
        points = [{ x: 0, y: height }, { x: width / 2, y: 0 }, { x: width, y: height }]
    } else if (kind === 'text') {
        objectKind = 'text'
        label = 'Text'
        fillMode = 'solid'
        strokeMode = 'none'
        strokeWidth = 0
        text = 'Vector Text'
    }

    const id = generateUniqueId(objectKind)
    return makeDesignerObject(
        id,
        label,
        objectKind,
        Math.round(center.x - width / 2),
        Math.round(center.y - height / 2),
        width,
        height,
        {
            points,
            anchors,
            fillMode,
            strokeMode,
            strokeWidth,
            radius,
            closed,
            text: text || undefined,
            fontSize: kind === 'text' ? 22 : undefined
        }
    )
}

/**
 * Creates the default waving starter character rig for an initial scene.
 */
export function createDefaultCharacterRig(): DesignerObject[] {
    const charGroup = makeDesignerObject('character', 'Character Rig', 'group', 310, 150, 180, 300, {
        fillMode: 'none',
        fill: '#FFFFFF',
        strokeMode: 'none',
        stroke: '#000000',
        strokeWidth: 1
    })

    const head = makeDesignerObject('head', 'Head', 'ellipse', 360, 150, 80, 80, {
        groupId: charGroup.id,
        relativeTo: charGroup.id,
        fill: '#FFD7B5',
        stroke: '#9A5D3F',
        pivotX: 0.5,
        pivotY: 0.8
    })

    const body = makeDesignerObject('body', 'Torso', 'rect', 348, 235, 104, 120, {
        groupId: charGroup.id,
        relativeTo: charGroup.id,
        fill: '#59AFFF',
        stroke: '#2377C8',
        radius: 8,
        pivotX: 0.5,
        pivotY: 0.5
    })

    const armL = makeDesignerObject('arm_l', 'Left Arm', 'rect', 310, 245, 32, 95, {
        groupId: charGroup.id,
        relativeTo: body.id,
        fill: '#FFD7B5',
        stroke: '#9A5D3F',
        radius: 12,
        pivotX: 0.5,
        pivotY: 0.1
    })

    const armR = makeDesignerObject('arm_r', 'Right Arm', 'rect', 458, 245, 32, 95, {
        groupId: charGroup.id,
        relativeTo: body.id,
        fill: '#FFD7B5',
        stroke: '#9A5D3F',
        radius: 12,
        pivotX: 0.5,
        pivotY: 0.1
    })

    return migrateLegacyGroupsToHierarchy([charGroup, head, body, armL, armR])
}

/**
 * Generates starter wave keyframes for the default character rig.
 */
export function createDefaultKeyframes(sceneObjects: DesignerObject[]): ObjectAnimation[] {
    const list: ObjectAnimation[] = []

    for (const obj of sceneObjects) {
        const state = captureObjectState(obj)
        const kf0: Keyframe = {
            id: `kf_${obj.id}_0`,
            frame: 0,
            state: { ...state },
            interpolation: 'ease-in-out'
        }

        if (obj.id === 'arm_r') {
            list.push({
                id: `anim_${obj.id}`,
                objectId: obj.id,
                keyframes: [
                    kf0,
                    {
                        id: `kf_${obj.id}_12`,
                        frame: 12,
                        state: { ...state, rotation: -45, y: state.y - 10 },
                        interpolation: 'ease-in-out'
                    },
                    {
                        id: `kf_${obj.id}_24`,
                        frame: 24,
                        state: { ...state, rotation: 30, y: state.y },
                        interpolation: 'ease-in-out'
                    },
                    {
                        id: `kf_${obj.id}_36`,
                        frame: 36,
                        state: { ...state, rotation: -45, y: state.y - 10 },
                        interpolation: 'ease-in-out'
                    },
                    {
                        id: `kf_${obj.id}_48`,
                        frame: 48,
                        state: { ...state, rotation: 0, y: state.y },
                        interpolation: 'ease-in-out'
                    }
                ]
            })
        } else if (obj.id === 'head') {
            list.push({
                id: `anim_${obj.id}`,
                objectId: obj.id,
                keyframes: [
                    kf0,
                    {
                        id: `kf_${obj.id}_24`,
                        frame: 24,
                        state: { ...state, rotation: 8 },
                        interpolation: 'ease-in-out'
                    },
                    {
                        id: `kf_${obj.id}_48`,
                        frame: 48,
                        state: { ...state, rotation: 0 },
                        interpolation: 'ease-in-out'
                    }
                ]
            })
        } else {
            list.push({
                id: `anim_${obj.id}`,
                objectId: obj.id,
                keyframes: [kf0]
            })
        }
    }

    return list
}
