import type {
    DesignerObject,
    DesignerPreset,
    ObjectKind,
    PresetElementSnapshot,
    PresetPropertySnapshot
} from '@/app/designer/types'
import { cloneDesignerObject, generateUniqueId } from './object-factory.fun'
import { computeWorldBounds, getObjectParentId } from './hierarchy.fun'

function deepCloneSnapshot(state: PresetPropertySnapshot): PresetPropertySnapshot {
    return {
        ...state,
        points: state.points ? state.points.map(p => ({ ...p })) : [],
        anchors: state.anchors
            ? state.anchors.map(a => ({
                ...a,
                handleIn: a.handleIn ? { ...a.handleIn } : null,
                handleOut: a.handleOut ? { ...a.handleOut } : null
            }))
            : undefined,
        gradientStops: state.gradientStops
            ? state.gradientStops.map(s => ({ ...s }))
            : undefined
    }
}

/**
 * Deep-clones a DesignerPreset so callers never share mutable references with stored presets.
 */
export function clonePreset(preset: DesignerPreset): DesignerPreset {
    return {
        id: preset.id,
        name: preset.name,
        category: preset.category,
        createdAt: preset.createdAt,
        updatedAt: preset.updatedAt,
        elements: preset.elements.map(el => ({
            slotId: el.slotId,
            slotName: el.slotName,
            kind: el.kind,
            parentSlotId: el.parentSlotId,
            state: deepCloneSnapshot(el.state)
        }))
    }
}

export function clonePresets(presets: DesignerPreset[]): DesignerPreset[] {
    return presets.map(clonePreset)
}

/**
 * Extracts an independent property snapshot from a live DesignerObject.
 */
export function capturePresetPropertySnapshot(obj: DesignerObject): PresetPropertySnapshot {
    const cloned = cloneDesignerObject(obj)
    return {
        x: cloned.x,
        y: cloned.y,
        width: cloned.width,
        height: cloned.height,
        rotation: cloned.rotation,
        scaleX: cloned.scaleX,
        scaleY: cloned.scaleY,
        opacity: cloned.opacity,
        pivotX: cloned.pivotX,
        pivotY: cloned.pivotY,
        fillMode: cloned.fillMode,
        fill: cloned.fill,
        gradientAngle: cloned.gradientAngle,
        gradientStops: cloned.gradientStops,
        strokeMode: cloned.strokeMode,
        stroke: cloned.stroke,
        strokeWidth: cloned.strokeWidth,
        strokeOpacity: cloned.strokeOpacity,
        strokeDash: cloned.strokeDash,
        strokeLinecap: cloned.strokeLinecap,
        strokeLinejoin: cloned.strokeLinejoin,
        radius: cloned.radius,
        hidden: cloned.hidden,
        closed: cloned.closed,
        points: cloned.points,
        anchors: cloned.anchors,
        text: cloned.text,
        fontSize: cloned.fontSize,
        fontFamily: cloned.fontFamily,
        fontWeight: cloned.fontWeight,
        textAlign: cloned.textAlign,
        svgData: cloned.svgData,
        imageAssetId: cloned.imageAssetId,
        imageData: cloned.imageData
    }
}

/**
 * Creates a reusable DesignerPreset snapshot from 1 or more selected objects.
 * Never retains live object IDs; converts any internal parent references to stable preset slot IDs.
 */
export function createPresetFromSelection(
    selectedObjects: DesignerObject[],
    name: string,
    category = 'General'
): DesignerPreset {
    const now = new Date().toISOString()
    const cleanName = name.trim() || 'Untitled Preset'
    const cleanCategory = category.trim() || 'General'

    const objIdToSlotId = new Map<string, string>()
    selectedObjects.forEach((obj, idx) => {
        objIdToSlotId.set(obj.id, `slot_${idx + 1}`)
    })

    const elements: PresetElementSnapshot[] = selectedObjects.map(obj => {
        const slotId = objIdToSlotId.get(obj.id)!
        const rawParentId = getObjectParentId(obj)
        const parentSlotId = rawParentId ? (objIdToSlotId.get(rawParentId) ?? null) : null
        return {
            slotId,
            slotName: obj.name,
            kind: obj.kind,
            parentSlotId,
            state: capturePresetPropertySnapshot(obj)
        }
    })

    return {
        id: generateUniqueId('preset'),
        name: cleanName,
        category: cleanCategory,
        createdAt: now,
        updatedAt: now,
        elements
    }
}

export type CompatibilityLevel = 'exact' | 'compatible' | 'incompatible'

const SHAPE_FAMILY = new Set<ObjectKind>(['rect', 'ellipse', 'polygon', 'star'])
const PATH_FAMILY = new Set<ObjectKind>(['line', 'curve', 'pen'])

/**
 * Determines whether a preset element's kind can cleanly apply its properties onto a target object.
 */
export function checkPresetKindCompatibility(
    presetKind: ObjectKind,
    targetKind: ObjectKind
): CompatibilityLevel {
    if (presetKind === targetKind) return 'exact'
    if (SHAPE_FAMILY.has(presetKind) && SHAPE_FAMILY.has(targetKind)) return 'compatible'
    if (PATH_FAMILY.has(presetKind) && PATH_FAMILY.has(targetKind)) return 'compatible'
    return 'incompatible'
}

export interface PresetApplyOptions {
    applyTransform?: boolean
    applyStyle?: boolean
    applyGeometry?: boolean
}

/**
 * Applies a single preset element's state onto a target DesignerObject (returning a new cloned object),
 * leaving the stored preset completely untouched.
 */
export function applyPresetElementToObject(
    target: DesignerObject,
    element: PresetElementSnapshot,
    options: PresetApplyOptions = {}
): DesignerObject {
    const applyTransform = options.applyTransform ?? true
    const applyStyle = options.applyStyle ?? true
    const applyGeometry = options.applyGeometry ?? (element.kind === target.kind)

    const snap = deepCloneSnapshot(element.state)
    const next: DesignerObject = cloneDesignerObject(target)

    if (applyTransform) {
        next.x = snap.x
        next.y = snap.y
        next.width = snap.width
        next.height = snap.height
        next.rotation = snap.rotation
        next.scaleX = snap.scaleX
        next.scaleY = snap.scaleY
        next.pivotX = snap.pivotX
        next.pivotY = snap.pivotY
        next.hidden = snap.hidden
    }

    if (applyStyle) {
        next.opacity = snap.opacity
        next.fillMode = snap.fillMode
        next.fill = snap.fill
        next.gradientAngle = snap.gradientAngle
        next.gradientStops = snap.gradientStops
        next.strokeMode = snap.strokeMode
        next.stroke = snap.stroke
        next.strokeWidth = snap.strokeWidth
        next.strokeOpacity = snap.strokeOpacity
        next.strokeDash = snap.strokeDash
        next.strokeLinecap = snap.strokeLinecap
        next.strokeLinejoin = snap.strokeLinejoin
        next.radius = snap.radius

        if (target.kind === 'text' && element.kind === 'text') {
            next.text = snap.text
            next.fontSize = snap.fontSize
            next.fontFamily = snap.fontFamily
            next.fontWeight = snap.fontWeight
            next.textAlign = snap.textAlign
        }
    }

    if (applyGeometry && element.kind === target.kind) {
        if (snap.points && snap.points.length > 0) {
            next.points = snap.points
        }
        if (snap.anchors) {
            next.anchors = snap.anchors
        }
        if (snap.closed !== undefined) {
            next.closed = snap.closed
        }
        if (snap.svgData !== undefined) {
            next.svgData = snap.svgData
        }
        if (snap.imageData !== undefined) {
            next.imageData = snap.imageData
            next.imageAssetId = snap.imageAssetId
        }
    }

    return next
}

/**
 * Computes a default best-effort mapping from preset slotId -> existing DesignerObject.id
 * preferring exact name matches, then exact kind, then compatible kind.
 */
export function buildDefaultPresetMapping(
    preset: DesignerPreset,
    candidateObjects: DesignerObject[]
): Record<string, string> {
    const mapping: Record<string, string> = {}
    const usedIds = new Set<string>()

    // Pass 1: exact name + compatible kind
    for (const el of preset.elements) {
        const match = candidateObjects.find(
            obj =>
                !usedIds.has(obj.id) &&
                obj.name.toLowerCase() === el.slotName.toLowerCase() &&
                checkPresetKindCompatibility(el.kind, obj.kind) !== 'incompatible'
        )
        if (match) {
            mapping[el.slotId] = match.id
            usedIds.add(match.id)
        }
    }

    // Pass 2: exact kind match
    for (const el of preset.elements) {
        if (mapping[el.slotId]) continue
        const match = candidateObjects.find(
            obj => !usedIds.has(obj.id) && obj.kind === el.kind
        )
        if (match) {
            mapping[el.slotId] = match.id
            usedIds.add(match.id)
        }
    }

    // Pass 3: broader compatible family
    for (const el of preset.elements) {
        if (mapping[el.slotId]) continue
        const match = candidateObjects.find(
            obj =>
                !usedIds.has(obj.id) &&
                checkPresetKindCompatibility(el.kind, obj.kind) !== 'incompatible'
        )
        if (match) {
            mapping[el.slotId] = match.id
            usedIds.add(match.id)
        }
    }

    return mapping
}

/**
 * Validates that every element in `preset` is mapped to a distinct, existing, compatible object.
 */
export function validatePresetMapping(
    preset: DesignerPreset,
    mapping: Record<string, string>,
    allObjects: DesignerObject[]
): { valid: boolean; errors: string[] } {
    const errors: string[] = []
    const objectMap = new Map<string, DesignerObject>()
    for (const obj of allObjects) objectMap.set(obj.id, obj)

    const usedTargets = new Set<string>()
    for (const el of preset.elements) {
        const targetId = mapping[el.slotId]
        if (!targetId) {
            errors.push(`"${el.slotName}" is not mapped to any canvas object.`)
            continue
        }
        if (usedTargets.has(targetId)) {
            errors.push(`Multiple preset items map to the same object (${targetId}).`)
            continue
        }
        usedTargets.add(targetId)

        const targetObj = objectMap.get(targetId)
        if (!targetObj) {
            errors.push(`Mapped target for "${el.slotName}" no longer exists.`)
            continue
        }
        const compat = checkPresetKindCompatibility(el.kind, targetObj.kind)
        if (compat === 'incompatible') {
            errors.push(`"${el.slotName}" (${el.kind}) is incompatible with "${targetObj.name}" (${targetObj.kind}).`)
        }
    }

    return { valid: errors.length === 0, errors }
}

/**
 * Applies a preset across `allObjects` according to a validated slot->objectId mapping.
 */
export function applyPresetWithMapping(
    allObjects: DesignerObject[],
    preset: DesignerPreset,
    mapping: Record<string, string>,
    options: PresetApplyOptions = {}
): { objects: DesignerObject[]; appliedIds: string[]; errors: string[] } {
    const validation = validatePresetMapping(preset, mapping, allObjects)
    if (!validation.valid) {
        return { objects: allObjects, appliedIds: [], errors: validation.errors }
    }

    const elementByTargetId = new Map<string, PresetElementSnapshot>()
    for (const el of preset.elements) {
        const targetId = mapping[el.slotId]
        if (targetId) elementByTargetId.set(targetId, el)
    }

    const appliedIds: string[] = []
    const nextObjects = allObjects.map(obj => {
        const el = elementByTargetId.get(obj.id)
        if (!el) return obj
        appliedIds.push(obj.id)
        return applyPresetElementToObject(obj, el, options)
    })

    return { objects: nextObjects, appliedIds, errors: [] }
}

/**
 * Instantiates a preset as brand-new independent DesignerObjects with freshly generated IDs
 * and reconstructed internal parent-child links.
 */
export function instantiatePresetAsNewObjects(
    preset: DesignerPreset,
    centerOffset?: { x: number; y: number }
): DesignerObject[] {
    const slotToNewId = new Map<string, string>()
    for (const el of preset.elements) {
        slotToNewId.set(el.slotId, generateUniqueId(el.kind))
    }

    let shiftX = 0
    let shiftY = 0
    if (centerOffset && preset.elements.length > 0) {
        const roots = preset.elements.filter(el => !el.parentSlotId)
        const basis = roots.length > 0 ? roots : preset.elements
        const minX = Math.min(...basis.map(e => e.state.x))
        const minY = Math.min(...basis.map(e => e.state.y))
        const maxX = Math.max(...basis.map(e => e.state.x + e.state.width))
        const maxY = Math.max(...basis.map(e => e.state.y + e.state.height))
        const cx = (minX + maxX) / 2
        const cy = (minY + maxY) / 2
        shiftX = Math.round(centerOffset.x - cx)
        shiftY = Math.round(centerOffset.y - cy)
    }

    return preset.elements.map(el => {
        const snap = deepCloneSnapshot(el.state)
        const id = slotToNewId.get(el.slotId)!
        const parentId = el.parentSlotId ? (slotToNewId.get(el.parentSlotId) ?? null) : null
        const applyOffset = parentId === null

        return {
            id,
            name: el.slotName,
            kind: el.kind,
            x: applyOffset ? snap.x + shiftX : snap.x,
            y: applyOffset ? snap.y + shiftY : snap.y,
            width: snap.width,
            height: snap.height,
            rotation: snap.rotation,
            scaleX: snap.scaleX,
            scaleY: snap.scaleY,
            opacity: snap.opacity,
            pivotX: snap.pivotX ?? 0.5,
            pivotY: snap.pivotY ?? 0.5,
            fillMode: snap.fillMode,
            fill: snap.fill,
            gradientAngle: snap.gradientAngle,
            gradientStops: snap.gradientStops,
            strokeMode: snap.strokeMode,
            stroke: snap.stroke,
            strokeWidth: snap.strokeWidth,
            strokeOpacity: snap.strokeOpacity,
            strokeDash: snap.strokeDash,
            strokeLinecap: snap.strokeLinecap,
            strokeLinejoin: snap.strokeLinejoin,
            radius: snap.radius,
            hidden: snap.hidden,
            locked: false,
            parentId,
            groupId: null,
            relativeTo: null,
            closed: snap.closed,
            points: snap.points,
            anchors: snap.anchors?.map((a, idx) => ({ ...a, id: `a_${id}_${idx}` })),
            text: snap.text,
            fontSize: snap.fontSize,
            fontFamily: snap.fontFamily,
            fontWeight: snap.fontWeight,
            textAlign: snap.textAlign,
            svgData: snap.svgData,
            imageAssetId: snap.imageAssetId,
            imageData: snap.imageData
        }
    })
}

/**
 * Reconstructs temporary synthetic objects and a bounding viewBox for rendering
 * a live mini SVG preview of a DesignerPreset.
 */
export function buildPresetPreviewData(preset: DesignerPreset): {
    viewBox: string
    objects: DesignerObject[]
} {
    const objs: DesignerObject[] = preset.elements.map(el => ({
        id: `${preset.id}_${el.slotId}`,
        name: el.slotName,
        kind: el.kind,
        locked: false,
        ...deepCloneSnapshot(el.state),
        parentId: el.parentSlotId ? `${preset.id}_${el.parentSlotId}` : null,
        groupId: null
    }))

    const visible = objs.filter(o => o.kind !== 'group' && !o.hidden)
    const basis = visible.length > 0 ? visible : objs
    if (basis.length === 0) {
        return { viewBox: '0 0 100 100', objects: [] }
    }

    const bounds = basis.map(o => computeWorldBounds(o, objs))
    const left = Math.min(...bounds.map(b => b.x))
    const top = Math.min(...bounds.map(b => b.y))
    const right = Math.max(...bounds.map(b => b.x + b.width))
    const bottom = Math.max(...bounds.map(b => b.y + b.height))
    const w = Math.max(10, right - left)
    const h = Math.max(10, bottom - top)
    const pad = Math.max(w, h) * 0.14

    return {
        viewBox: `${left - pad} ${top - pad} ${w + pad * 2} ${h + pad * 2}`,
        objects: objs
    }
}
