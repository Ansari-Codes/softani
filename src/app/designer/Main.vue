<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CompAddObjectDialog from './comps/CompAddObjectDialog.vue'
import CompApplyPresetModal from './comps/CompApplyPresetModal.vue'
import CompCanvas from './comps/CompCanvas.vue'
import CompDeleteParentModal from './comps/CompDeleteParentModal.vue'
import CompExportModal from './comps/CompExportModal.vue'
import CompHeader from './comps/CompHeader.vue'
import CompObjectTree from './comps/CompObjectTree.vue'
import CompProperties from './comps/CompProperties.vue'
import CompShortcutsModal from './comps/CompShortcutsModal.vue'
import CompToolbar from './comps/CompToolbar.vue'
import CompContextMenu, { type ContextMenuItem } from '@/comps/CompContextMenu.vue'
import type {
    AddObjectKind,
    AlignDirection,
    AnchorType,
    BoundingBox,
    DesignerObject,
    DesignerPreset,
    DraftPath,
    Interaction,
    ObjectKind,
    PaintMode,
    ParentDeletePolicy,
    PathAnchor,
    PathQuality,
    Point,
    Tool
} from './types'

import {
    alignPathAnchors,
    distributePathAnchors,
    generatePolygonAnchors,
    generatePolygonPoints,
    generateStarAnchors,
    generateStarPoints,
    normalizePathAnchors,
    screenToWorld,
    toLocalPoint,
    toWorldPoint
} from '@/funcs/geometry.fun'

import {
    applyCollectiveWorldMatrixDelta,
    applyCollectiveWorldTranslation,
    applyWorldTransformToObject,
    computeCollectiveWorldBounds,
    computeWorldBounds,
    deleteObjectWithPolicy,
    doesBoxIntersect,
    filterTopMostSelectedIds,
    getDirectChildren,
    getObjectParentId,
    getWorldTransform,
    isAncestorHidden,
    isAncestorLocked,
    makeWorldRotationMatrixAround,
    makeWorldScaleMatrixAround,
    migrateLegacyGroupsToHierarchy,
    reparentObjectPreserveWorld,
    wouldCreateCycle
} from '@/funcs/hierarchy.fun'

import {
    applyPresetWithMapping,
    clonePresets,
    createPresetFromSelection,
    instantiatePresetAsNewObjects
} from '@/funcs/preset.fun'

import { cloneDesignerObjects } from '@/funcs/object-factory.fun'

import {
    applyAnchorHandleConstraints,
    convertAnchorType,
    ensureAnchors,
    insertAnchorIntoBezierPath,
    removeAnchorFromBezierPath
} from '@/funcs/bezier.fun'

import { optimizeFreeformPath } from '@/funcs/optimization.fun'

import { copyToClipboard, generateUniqueId, hasClipboardContent, pasteFromClipboard } from '@/utils/clipboard.util'
import { exportObjectJson, exportPngFile, exportProjectJson, exportSvgFile, generateSvgDocument } from '@/utils/export.util'
import { HistoryManager } from '@/utils/history.util'
import { parseProjectJson, parseSvgFile } from '@/utils/import.util'

const props = withDefaults(defineProps<{
    isActive?: boolean
}>(), {
    isActive: true
})

const emit = defineEmits<{
    'switch-mode': [mode: 'welcome' | 'designer' | 'animator']
}>()

// --- Independent Designer Project State ---
const projectName = ref('Character Rig Studio')
const notice = ref('')
const selectedTool = ref<Tool>('select')
const freeformQuality = ref<PathQuality>('balanced')
const activeInteraction = ref<Interaction>(null)
const zoom = ref(1)
const offset = ref<Point>({ x: 0, y: 0 })
const spacePressed = ref(false)
const showLeftPanel = ref(true)

// Presets owned independently by Designer
const presets = ref<DesignerPreset[]>([])

// Anchor selection in pointer mode
const selectedAnchorIndices = ref<number[]>([])

// Marquee selection box
const marqueeBox = ref<BoundingBox | null>(null)
const marqueeStart = ref<Point | null>(null)

// Modals & Dialogs
const isAddDialogOpen = ref(false)
const isExportModalOpen = ref(false)
const isShortcutsModalOpen = ref(false)
const isDeleteParentModalOpen = ref(false)
const pendingDeleteIds = ref<string[]>([])
const deleteModalTargetNames = ref<string[]>([])
const deleteModalChildCount = ref(0)
const isApplyPresetModalOpen = ref(false)
const activePresetForApply = ref<DesignerPreset | null>(null)

// Canvas Context Menu
const canvasContextMenu = ref<{
    visible: boolean
    x: number
    y: number
    objectId: string | null
}>({
    visible: false,
    x: 0,
    y: 0,
    objectId: null
})

// Hidden file inputs
const svgFileInput = ref<HTMLInputElement | null>(null)
const projectFileInput = ref<HTMLInputElement | null>(null)
const canvasCompRef = ref<{ getCanvasElement: () => HTMLElement | null } | null>(null)

// History Stack Manager
const history = new HistoryManager(50)
const canUndo = ref(false)
const canRedo = ref(false)

function syncHistoryState() {
    canUndo.value = history.canUndo()
    canRedo.value = history.canRedo()
}

function pushHistory(description = 'Edit') {
    history.record(objects.value, selectedIds.value, description, clonePresets(presets.value))
    syncHistoryState()
}

// Starter Character Rig with 3-Level Parent-Child Hierarchy
function createInitialObjects(): DesignerObject[] {
    const body = makeObject('body', 'Torso', 'rect', 200, 175, 100, 120, {
        parentId: null,
        fill: '#59AFFF',
        stroke: '#2377C8',
        radius: 10
    })

    const head = makeObject('head', 'Head', 'ellipse', 10, -85, 80, 80, {
        parentId: body.id,
        fill: '#FFD7B5',
        stroke: '#9A5D3F'
    })

    const armL = makeObject('arm_l', 'Left Arm', 'rect', -38, 8, 30, 85, {
        parentId: body.id,
        fill: '#FFD7B5',
        stroke: '#9A5D3F',
        radius: 12,
        pivotX: 0.5,
        pivotY: 0.1
    })

    const handL = makeObject('hand_l', 'Left Hand', 'ellipse', 2, 82, 26, 24, {
        parentId: armL.id,
        fill: '#FFC697',
        stroke: '#9A5D3F'
    })

    const armR = makeObject('arm_r', 'Right Arm', 'rect', 108, 8, 30, 85, {
        parentId: body.id,
        fill: '#FFD7B5',
        stroke: '#9A5D3F',
        radius: 12,
        pivotX: 0.5,
        pivotY: 0.1
    })

    const handR = makeObject('hand_r', 'Right Hand', 'ellipse', 2, 82, 26, 24, {
        parentId: armR.id,
        fill: '#FFC697',
        stroke: '#9A5D3F'
    })

    const legs = makeObject('legs', 'Legs', 'rect', 5, 122, 90, 90, {
        parentId: body.id,
        fill: '#273449',
        stroke: '#1F2937',
        radius: 6
    })

    return [body, head, armL, handL, armR, handR, legs]
}

function makeObject(
    id: string,
    name: string,
    kind: ObjectKind,
    x: number,
    y: number,
    width: number,
    height: number,
    extra: Partial<DesignerObject> = {}
): DesignerObject {
    return {
        id,
        name,
        kind,
        x,
        y,
        width,
        height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        pivotX: 0.5,
        pivotY: 0.5,
        fillMode: ['line', 'curve', 'pen'].includes(kind) ? 'none' : 'solid',
        fill: '#59AFFF',
        strokeMode: 'solid',
        stroke: '#2377C8',
        strokeWidth: 2,
        strokeOpacity: 1,
        radius: 0,
        hidden: false,
        locked: false,
        groupId: null,
        parentId: null,
        relativeTo: null,
        closed: ['rect', 'ellipse', 'polygon', 'star'].includes(kind),
        points: [],
        anchors: undefined,
        ...extra
    }
}

const objects = ref<DesignerObject[]>(createInitialObjects())
const selectedIds = ref<string[]>([])
const draft = ref<DraftPath | null>(null)

// Interaction tracking
const interactionStart = ref({
    pointer: { x: 0, y: 0 },
    offset: { x: 0, y: 0 },
    object: null as DesignerObject | null,
    objectsSnapshot: [] as DesignerObject[],
    topMostSelectedIds: [] as string[],
    selectionBoundsStart: null as BoundingBox | null,
    clickedPendingCollapseId: null as string | null,
    wasDragMoved: false,
    handle: '',
    anchorIndex: -1,
    handleType: '' as 'in' | 'out' | '',
    initialAnchorPositions: [] as Array<{ idx: number; x: number; y: number }>,
    startAngle: 0
})

// Computed
const visibleObjects = computed(() =>
    objects.value.filter(o => o.kind !== 'group' && !o.hidden && !isAncestorHidden(o, objects.value))
)

const selectedObjects = computed(() =>
    objects.value.filter(o => selectedIds.value.includes(o.id))
)

const selectedObject = computed(() =>
    selectedIds.value.length === 1
        ? objects.value.find(o => o.id === selectedIds.value[0]) ?? null
        : null
)

const selectionBounds = computed(() =>
    computeCollectiveWorldBounds(selectedObjects.value, objects.value)
)

function setDimension(axis: 'width' | 'height', targetValue: number) {
    const obj = selectedObject.value
    if (!obj || !Number.isFinite(targetValue) || targetValue <= 0) return
    pushHistory(`Resize ${obj.name}`)

    const factor = targetValue / Math.max(1, obj[axis])
    obj[axis] = targetValue

    const scaleX = axis === 'width' ? factor : 1
    const scaleY = axis === 'height' ? factor : 1

    if (obj.anchors && obj.anchors.length > 0) {
        obj.anchors = obj.anchors.map(a => ({
            ...a,
            x: a.x * scaleX,
            y: a.y * scaleY,
            handleIn: a.handleIn ? { x: a.handleIn.x * scaleX, y: a.handleIn.y * scaleY } : null,
            handleOut: a.handleOut ? { x: a.handleOut.x * scaleX, y: a.handleOut.y * scaleY } : null
        }))
    }
    if (obj.points && obj.points.length > 0) {
        obj.points = obj.points.map(p => ({ x: p.x * scaleX, y: p.y * scaleY }))
    }
}

function updateProperty(key: string, value: string | number | boolean) {
    const obj = selectedObject.value
    if (!obj) return

    if (key === 'width' || key === 'height') {
        if (typeof value === 'number') setDimension(key, value)
        return
    }

    pushHistory(`Update ${key}`)

    if (typeof value === 'boolean') {
        (obj as Record<string, unknown>)[key] = value
        return
    }

    if (key === 'name' || key === 'fill' || key === 'stroke' || key === 'text' || key === 'fontWeight') {
        if (typeof value === 'string') (obj as Record<string, unknown>)[key] = value
        return
    }
    if (key === 'fillMode' || key === 'strokeMode') {
        if (value === 'none' || value === 'solid' || value === 'gradient') {
            obj[key] = value as PaintMode
        }
        return
    }
    if (key === 'strokeDash' || key === 'strokeLinecap' || key === 'strokeLinejoin' || key === 'textAlign') {
        (obj as Record<string, unknown>)[key] = value
        return
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        (obj as Record<string, unknown>)[key] = value
    }
}

function updateWorldPosition(axis: 'x' | 'y', value: number) {
    const obj = selectedObject.value
    if (!obj || !Number.isFinite(value)) return
    pushHistory(`Move ${obj.name} (World ${axis.toUpperCase()})`)
    const updated = applyWorldTransformToObject(
        obj,
        axis === 'x' ? { x: value } : { y: value },
        objects.value
    )
    objects.value = objects.value.map(o => (o.id === obj.id ? updated : o))
}

// Direct Anchor Editing Handlers
function handleSetAnchorType(indices: number[], type: AnchorType) {
    const obj = selectedObject.value
    if (!obj || !obj.anchors) return
    pushHistory(`Convert Anchor to ${type}`)

    for (const idx of indices) {
        if (obj.anchors[idx]) {
            obj.anchors[idx] = convertAnchorType(obj.anchors[idx], type)
        }
    }
    setNotice(`Converted ${indices.length} anchor(s) to ${type}.`)
}

function handleAlignAnchors(direction: AlignDirection) {
    const obj = selectedObject.value
    if (!obj || !obj.anchors || selectedAnchorIndices.value.length < 2) return
    pushHistory(`Align Anchors ${direction}`)
    alignPathAnchors(obj.anchors, selectedAnchorIndices.value, direction)
    setNotice(`Aligned anchors ${direction}.`)
}

function handleDistributeAnchors(direction: 'distribute-h' | 'distribute-v') {
    const obj = selectedObject.value
    if (!obj || !obj.anchors || selectedAnchorIndices.value.length < 3) return
    pushHistory(`Distribute Anchors`)
    distributePathAnchors(obj.anchors, selectedAnchorIndices.value, direction)
    setNotice('Distributed anchors.')
}

function handleDeleteSelectedAnchors() {
    const obj = selectedObject.value
    if (!obj || !obj.anchors || selectedAnchorIndices.value.length === 0) return
    if (obj.anchors.length - selectedAnchorIndices.value.length < 2) {
        setNotice('Paths must have at least two anchors.')
        return
    }

    pushHistory('Delete Anchors')
    // Remove in descending index order to avoid index shifts
    const sorted = [...selectedAnchorIndices.value].sort((a, b) => b - a)
    for (const idx of sorted) {
        obj.anchors = removeAnchorFromBezierPath(obj.anchors, idx, obj.closed)
    }
    selectedAnchorIndices.value = []
    setNotice(`Deleted anchor(s).`)
}

function handleOptimizePath(quality: PathQuality) {
    const obj = selectedObject.value
    if (!obj) return

    pushHistory(`Simplify Path (${quality})`)
    const raw = obj.anchors && obj.anchors.length > 0
        ? obj.anchors.map(a => ({ x: a.x, y: a.y }))
        : obj.points

    const optimized = optimizeFreeformPath(raw, quality, obj.closed)
    obj.anchors = optimized.anchors
    obj.points = optimized.points
    selectedAnchorIndices.value = []
    setNotice(`Path simplified to ${optimized.anchors.length} anchors.`)
}

function setNotice(msg: string) {
    notice.value = msg
    window.setTimeout(() => {
        if (notice.value === msg) notice.value = ''
    }, 2800)
}

function selectObject(id: string, additive = false) {
    if (additive) {
        selectedIds.value = selectedIds.value.includes(id)
            ? selectedIds.value.filter(sId => sId !== id)
            : [...selectedIds.value, id]
    } else {
        selectedIds.value = [id]
    }
    selectedAnchorIndices.value = []
}

// Canvas Geometry Helpers
function getCanvasCenter(): Point {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) return { x: 250, y: 200 }
    const rect = el.getBoundingClientRect()
    return screenToWorld(
        { x: rect.width / 2, y: rect.height / 2 },
        offset.value,
        zoom.value
    )
}

// Object Creation
function handleAddObject(kind: AddObjectKind, sides = 5) {
    if (kind === 'custom-polygon') {
        draft.value = { kind: 'polygon', points: [], anchors: [], closed: true }
        selectedIds.value = []
        selectedTool.value = 'pointer'
        setNotice('Click on canvas to place vertices. Double-click or press Enter to finish.')
        return
    }

    if (kind === 'custom-pen') {
        draft.value = { kind: 'pen', points: [], anchors: [] }
        selectedIds.value = []
        selectedTool.value = 'pen'
        setNotice('Bézier Pen: Click to place corner anchor, drag to create smooth handles.')
        return
    }

    const center = getCanvasCenter()
    const width = kind === 'rect' || kind === 'rounded-rect' ? 120 : kind === 'text' ? 140 : 100
    const height = kind === 'rect' || kind === 'rounded-rect' ? 90 : kind === 'text' ? 36 : 100

    let objectKind: ObjectKind = 'rect'
    let points: Point[] = []
    let anchors: PathAnchor[] | undefined
    let fillMode: PaintMode = 'solid'
    let strokeMode: PaintMode = 'solid'
    let text = ''
    let radius = 0
    let closed = true

    if (kind === 'rect') {
        objectKind = 'rect'
        radius = 8
    } else if (kind === 'rounded-rect') {
        objectKind = 'rect'
        radius = 22
    } else if (kind === 'ellipse') {
        objectKind = 'ellipse'
    } else if (kind === 'triangle') {
        objectKind = 'polygon'
        anchors = generatePolygonAnchors(width, height, 3)
        points = generatePolygonPoints(width, height, 3)
    } else if (kind === 'polygon') {
        objectKind = 'polygon'
        anchors = generatePolygonAnchors(width, height, sides)
        points = generatePolygonPoints(width, height, sides)
    } else if (kind === 'star') {
        objectKind = 'star'
        anchors = generateStarAnchors(width, height, sides, 0.45)
        points = generateStarPoints(width, height, sides, 0.45)
    } else if (kind === 'line') {
        objectKind = 'line'
        fillMode = 'none'
        closed = false
        anchors = [
            { id: 'l_0', x: 0, y: 0, type: 'corner', handleIn: null, handleOut: null },
            { id: 'l_1', x: width, y: height, type: 'corner', handleIn: null, handleOut: null }
        ]
        points = [{ x: 0, y: 0 }, { x: width, y: height }]
    } else if (kind === 'curve') {
        objectKind = 'curve'
        fillMode = 'none'
        closed = false
        anchors = [
            { id: 'c_0', x: 0, y: height, type: 'smooth', handleIn: null, handleOut: { x: width / 3, y: -height / 2 } },
            { id: 'c_1', x: width, y: height, type: 'smooth', handleIn: { x: -width / 3, y: -height / 2 }, handleOut: null }
        ]
        points = [{ x: 0, y: height }, { x: width / 2, y: 0 }, { x: width, y: height }]
    } else if (kind === 'text') {
        objectKind = 'text'
        fillMode = 'solid'
        strokeMode = 'none'
        text = 'Vector Text'
    }

    const id = generateUniqueId(objectKind)
    const newObj = makeObject(
        id,
        kind.charAt(0).toUpperCase() + kind.slice(1),
        objectKind,
        center.x - width / 2,
        center.y - height / 2,
        width,
        height,
        {
            points,
            anchors,
            fillMode,
            strokeMode,
            radius,
            closed,
            text: text || undefined,
            fontSize: kind === 'text' ? 22 : undefined
        }
    )

    pushHistory(`Add ${newObj.name}`)
    objects.value.push(newObj)
    selectedIds.value = [id]
    selectedTool.value = 'select'
    setNotice(`Added ${newObj.name}`)
}

function finishDraft() {
    if (!draft.value) return

    if (draft.value.kind === 'freeform') {
        if (draft.value.points.length < 2) {
            cancelDraft()
            return
        }

        const { anchors } = optimizeFreeformPath(draft.value.points, freeformQuality.value, false)
        const normalized = normalizePathAnchors(anchors)
        const id = generateUniqueId('pen')

        const newObj = makeObject(
            id,
            'Freeform Stroke',
            'pen',
            normalized.offsetX,
            normalized.offsetY,
            normalized.width,
            normalized.height,
            {
                anchors: normalized.anchors,
                points: normalized.anchors.map(a => ({ x: a.x, y: a.y })),
                fillMode: 'none',
                strokeMode: 'solid',
                strokeWidth: 2,
                closed: false
            }
        )

        pushHistory(`Draw ${newObj.name}`)
        objects.value.push(newObj)
        selectedIds.value = [id]
        selectedTool.value = 'select'
        draft.value = null
        activeInteraction.value = null
        setNotice(`Generated optimized path with ${normalized.anchors.length} anchors.`)
        return
    }

    // Pen or Polygon draft
    const draftAnchors = draft.value.anchors && draft.value.anchors.length > 0
        ? draft.value.anchors
        : draft.value.points.map((p, idx) => ({
            id: `draft_${idx}`,
            x: p.x,
            y: p.y,
            type: 'corner' as AnchorType,
            handleIn: null,
            handleOut: null
        }))

    if (draftAnchors.length < 2) {
        cancelDraft()
        return
    }

    const isClosed = Boolean(draft.value.closed)
    const normalized = normalizePathAnchors(draftAnchors)
    const id = generateUniqueId(isClosed ? 'polygon' : 'pen')

    const newObj = makeObject(
        id,
        isClosed ? 'Vector Polygon' : 'Bézier Curve',
        isClosed ? 'polygon' : 'curve',
        normalized.offsetX,
        normalized.offsetY,
        normalized.width,
        normalized.height,
        {
            anchors: normalized.anchors,
            points: normalized.anchors.map(a => ({ x: a.x, y: a.y })),
            fillMode: isClosed ? 'solid' : 'none',
            strokeMode: 'solid',
            strokeWidth: 2,
            closed: isClosed
        }
    )

    pushHistory(`Create ${newObj.name}`)
    objects.value.push(newObj)
    selectedIds.value = [id]
    selectedTool.value = 'select'
    draft.value = null
    activeInteraction.value = null
    setNotice(`Created ${newObj.name}`)
}

function cancelDraft() {
    draft.value = null
    activeInteraction.value = null
    selectedTool.value = 'select'
    setNotice('Drawing cancelled.')
}

// Layer Operations
function toggleHidden(id: string) {
    const obj = objects.value.find(o => o.id === id)
    if (!obj) return
    pushHistory(obj.hidden ? `Show ${obj.name}` : `Hide ${obj.name}`)
    obj.hidden = !obj.hidden
}

function toggleLocked(id: string) {
    const obj = objects.value.find(o => o.id === id)
    if (!obj) return
    pushHistory(obj.locked ? `Unlock ${obj.name}` : `Lock ${obj.name}`)
    obj.locked = !obj.locked
}

function renameObject(id: string, name: string) {
    const obj = objects.value.find(o => o.id === id)
    if (obj) {
        pushHistory(`Rename ${obj.name}`)
        obj.name = name
    }
}

function reorderSelection(id: string, direction: -1 | 1) {
    const idx = objects.value.findIndex(o => o.id === id)
    if (idx === -1) return
    const nextIdx = idx + direction
    if (nextIdx < 0 || nextIdx >= objects.value.length) return

    pushHistory('Reorder Layer')
    const item = objects.value.splice(idx, 1)[0]
    objects.value.splice(nextIdx, 0, item)
}

function reorderRelative(sourceId: string, targetId: string, position: 'before' | 'after') {
    if (sourceId === targetId) return
    const targetObj = objects.value.find(o => o.id === targetId)
    if (!targetObj) return
    const targetParentId = getObjectParentId(targetObj)
    if (wouldCreateCycle(sourceId, targetParentId, objects.value)) {
        setNotice('Cannot move object inside its own descendant.')
        return
    }

    pushHistory('Reorder Layer')
    let next = objects.value
    if (getObjectParentId(objects.value.find(o => o.id === sourceId)!) !== targetParentId) {
        const rep = reparentObjectPreserveWorld(next, sourceId, targetParentId)
        if (!rep.ok) return
        next = rep.objects
    }
    const sourceItem = next.find(o => o.id === sourceId)
    if (!sourceItem) return
    const withoutSource = next.filter(o => o.id !== sourceId)
    const targetIndex = withoutSource.findIndex(o => o.id === targetId)
    if (targetIndex === -1) return
    // In CompObjectTree UI, top items are higher indices in flat array, so visual 'before' puts item AFTER target in render order
    const insertAt = position === 'before' ? targetIndex + 1 : targetIndex
    withoutSource.splice(insertAt, 0, sourceItem)
    objects.value = withoutSource
}

function handleReparentObject(objectId: string, newParentId: string | null) {
    const res = reparentObjectPreserveWorld(objects.value, objectId, newParentId)
    if (!res.ok) {
        setNotice(res.reason || 'Cannot create cyclic parent-child relationship.')
        return
    }
    pushHistory(newParentId ? 'Reparent Object' : 'Unparent to Root')
    objects.value = res.objects
    setNotice(newParentId ? 'Object reparented preserving world transform.' : 'Moved object to root level.')
}

function parentSelectionToLast() {
    if (selectedIds.value.length < 2) {
        setNotice('Select child objects and then select the parent object last.')
        return
    }
    const targetParentId = selectedIds.value[selectedIds.value.length - 1]
    const childIds = selectedIds.value.slice(0, -1)

    let next = cloneDesignerObjects(objects.value)
    let changed = 0
    for (const cid of childIds) {
        if (cid === targetParentId) continue
        const res = reparentObjectPreserveWorld(next, cid, targetParentId)
        if (!res.ok) {
            setNotice(res.reason || 'Cannot reparent selection: would create cycle.')
            return
        }
        next = res.objects
        changed++
    }
    if (changed === 0) return
    pushHistory('Parent Selection')
    objects.value = next
    const parentName = next.find(o => o.id === targetParentId)?.name || 'parent'
    setNotice(`Parented ${changed} object(s) under ${parentName}.`)
}

function unparentSelection() {
    const parentedIds = selectedObjects.value
        .filter(o => getObjectParentId(o) !== null)
        .map(o => o.id)
    if (parentedIds.length === 0) {
        setNotice('Selected object(s) are already at root level.')
        return
    }
    let next = cloneDesignerObjects(objects.value)
    for (const id of parentedIds) {
        const res = reparentObjectPreserveWorld(next, id, null)
        if (res.ok) next = res.objects
    }
    pushHistory('Unparent Selection')
    objects.value = next
    setNotice(`Moved ${parentedIds.length} object(s) to root level.`)
}

function bringToFront(id: string) {
    const idx = objects.value.findIndex(o => o.id === id)
    if (idx === -1 || idx === objects.value.length - 1) return
    pushHistory('Bring to Front')
    const item = objects.value.splice(idx, 1)[0]
    objects.value.push(item)
}

function sendToBack(id: string) {
    const idx = objects.value.findIndex(o => o.id === id)
    if (idx <= 0) return
    pushHistory('Send to Back')
    const item = objects.value.splice(idx, 1)[0]
    objects.value.unshift(item)
}

function duplicateSelection() {
    if (selectedObjects.value.length === 0) return
    pushHistory('Duplicate')
    copyToClipboard(selectedObjects.value)
    const pasted = pasteFromClipboard(20)
    objects.value.push(...pasted)
    selectedIds.value = pasted.map(p => p.id)
    setNotice('Duplicated selection.')
}

function duplicateSingleObject(id: string) {
    const obj = objects.value.find(o => o.id === id)
    if (!obj) return
    copyToClipboard([obj])
    const pasted = pasteFromClipboard(20)
    objects.value.push(...pasted)
    selectedIds.value = pasted.map(p => p.id)
    pushHistory(`Duplicate ${obj.name}`)
}

function initiateDelete(idsToDelete: string[]) {
    if (idsToDelete.length === 0) return
    const idSet = new Set(idsToDelete)
    const parentsWithUnselectedChildren = idsToDelete
        .map(id => objects.value.find(o => o.id === id))
        .filter((o): o is DesignerObject => Boolean(o))
        .filter(o => getDirectChildren(o.id, objects.value).some(c => !idSet.has(c.id)))

    if (parentsWithUnselectedChildren.length > 0) {
        const childCount = parentsWithUnselectedChildren.reduce(
            (sum, p) => sum + getDirectChildren(p.id, objects.value).length,
            0
        )
        pendingDeleteIds.value = [...idsToDelete]
        deleteModalTargetNames.value = parentsWithUnselectedChildren.map(p => p.name)
        deleteModalChildCount.value = childCount
        isDeleteParentModalOpen.value = true
        return
    }

    executeDeleteWithPolicy(idsToDelete, 'cascade')
}

function executeDeleteWithPolicy(idsToDelete: string[], policy: ParentDeletePolicy) {
    if (idsToDelete.length === 0) return
    pushHistory('Delete Objects')
    let next = cloneDesignerObjects(objects.value)
    const orderedIds = policy === 'cascade'
        ? filterTopMostSelectedIds(idsToDelete, next)
        : idsToDelete

    for (const id of orderedIds) {
        next = deleteObjectWithPolicy(next, id, policy)
    }

    objects.value = next
    selectedIds.value = []
    selectedAnchorIndices.value = []
    pendingDeleteIds.value = []
    isDeleteParentModalOpen.value = false
    setNotice(policy === 'promote-children' ? 'Deleted parent and preserved children.' : 'Deleted.')
}

function deleteSelection() {
    initiateDelete(selectedIds.value)
}

function deleteSingleObject(id: string) {
    initiateDelete([id])
}

// Alignment using world bounding boxes & parent-aware world updates
function handleAlignment(direction: AlignDirection) {
    const topIds = filterTopMostSelectedIds(selectedIds.value, objects.value)
    if (topIds.length < 2) return
    pushHistory(`Align ${direction}`)

    const items = topIds
        .map(id => objects.value.find(o => o.id === id))
        .filter((o): o is DesignerObject => Boolean(o))
    const boxes = items.map(o => ({ obj: o, b: computeWorldBounds(o, objects.value) }))

    const minX = Math.min(...boxes.map(x => x.b.x))
    const maxX = Math.max(...boxes.map(x => x.b.x + x.b.width))
    const minY = Math.min(...boxes.map(x => x.b.y))
    const maxY = Math.max(...boxes.map(x => x.b.y + x.b.height))
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2

    const updatedMap = new Map<string, DesignerObject>()
    for (const { obj, b } of boxes) {
        let dx = 0
        let dy = 0
        if (direction === 'left') dx = minX - b.x
        else if (direction === 'center-h') dx = centerX - (b.x + b.width / 2)
        else if (direction === 'right') dx = maxX - (b.x + b.width)
        else if (direction === 'top') dy = minY - b.y
        else if (direction === 'center-v') dy = centerY - (b.y + b.height / 2)
        else if (direction === 'bottom') dy = maxY - (b.y + b.height)

        const wt = getWorldTransform(obj, objects.value)
        updatedMap.set(
            obj.id,
            applyWorldTransformToObject(obj, { x: wt.x + dx, y: wt.y + dy }, objects.value)
        )
    }

    objects.value = objects.value.map(o => updatedMap.get(o.id) ?? o)
    setNotice(`Aligned ${direction}`)
}

// Undo / Redo
function handleUndo() {
    const prev = history.undo(objects.value, selectedIds.value, clonePresets(presets.value))
    if (prev) {
        objects.value = prev.objects
        selectedIds.value = prev.selectedIds
        if (prev.presets) presets.value = clonePresets(prev.presets)
        selectedAnchorIndices.value = []
        syncHistoryState()
        setNotice(`Undo: ${prev.description}`)
    }
}

function handleRedo() {
    const next = history.redo(objects.value, selectedIds.value, clonePresets(presets.value))
    if (next) {
        objects.value = next.objects
        selectedIds.value = next.selectedIds
        if (next.presets) presets.value = clonePresets(next.presets)
        selectedAnchorIndices.value = []
        syncHistoryState()
        setNotice(`Redo: ${next.description}`)
    }
}

// Clipboard
function handleCopy() {
    if (selectedObjects.value.length === 0) return
    copyToClipboard(selectedObjects.value)
    setNotice('Copied to clipboard.')
}

function handlePaste() {
    if (!hasClipboardContent()) return
    pushHistory('Paste Objects')
    const pasted = pasteFromClipboard(24)
    objects.value.push(...pasted)
    selectedIds.value = pasted.map(p => p.id)
    setNotice('Pasted from clipboard.')
}

// Presets Workflow
function handleCreatePreset(name: string, category: string) {
    if (selectedObjects.value.length === 0) {
        setNotice('Select one or more objects first to save a preset.')
        return
    }
    pushHistory(`Create Preset "${name}"`)
    const created = createPresetFromSelection(selectedObjects.value, name, category)
    presets.value.push(created)
    setNotice(`Saved preset "${created.name}" (${created.elements.length} element${created.elements.length === 1 ? '' : 's'})`)
}

function handleOpenApplyPreset(presetId: string) {
    const preset = presets.value.find(p => p.id === presetId)
    if (!preset) return
    activePresetForApply.value = preset
    isApplyPresetModalOpen.value = true
}

function handleConfirmApplyPreset(
    presetId: string,
    mapping: Record<string, string>,
    options: { applyTransform: boolean; applyStyle: boolean }
) {
    const preset = presets.value.find(p => p.id === presetId) ?? activePresetForApply.value
    if (!preset) return
    const res = applyPresetWithMapping(objects.value, preset, mapping, options)
    if (res.appliedIds.length === 0) {
        setNotice(res.errors[0] || 'No matching targets selected.')
        return
    }
    pushHistory(`Apply Preset "${preset.name}"`)
    objects.value = res.objects
    selectedIds.value = res.appliedIds
    isApplyPresetModalOpen.value = false
    activePresetForApply.value = null
    setNotice(`Applied preset "${preset.name}" to ${res.appliedIds.length} object(s).`)
}

function handleInsertPreset(presetId: string) {
    const preset = presets.value.find(p => p.id === presetId)
    if (!preset) return
    const center = getCanvasCenter()
    const inserted = instantiatePresetAsNewObjects(preset, center)
    if (inserted.length === 0) return
    pushHistory(`Insert Preset "${preset.name}"`)
    objects.value.push(...inserted)
    selectedIds.value = inserted.map(o => o.id)
    isApplyPresetModalOpen.value = false
    activePresetForApply.value = null
    setNotice(`Inserted preset "${preset.name}" (${inserted.length} object${inserted.length === 1 ? '' : 's'}).`)
}

function handleRenamePreset(presetId: string, newName: string) {
    const preset = presets.value.find(p => p.id === presetId)
    if (!preset || !newName.trim()) return
    pushHistory(`Rename Preset "${preset.name}"`)
    preset.name = newName.trim()
}

function handleDuplicatePreset(presetId: string) {
    const preset = presets.value.find(p => p.id === presetId)
    if (!preset) return
    pushHistory(`Duplicate Preset "${preset.name}"`)
    const cloned = clonePresets([preset])[0]
    cloned.id = generateUniqueId('preset')
    cloned.name = `${preset.name} Copy`
    cloned.createdAt = new Date().toISOString()
    cloned.updatedAt = cloned.createdAt
    presets.value.push(cloned)
    setNotice(`Duplicated preset "${preset.name}".`)
}

function handleDeletePreset(presetId: string) {
    const preset = presets.value.find(p => p.id === presetId)
    if (!preset) return
    pushHistory(`Delete Preset "${preset.name}"`)
    presets.value = presets.value.filter(p => p.id !== presetId)
    setNotice(`Deleted preset "${preset.name}".`)
}

// File IO
function handleNewProject() {
    projectName.value = 'Untitled Vector Project'
    objects.value = []
    presets.value = []
    selectedIds.value = []
    selectedAnchorIndices.value = []
    draft.value = null
    history.clear()
    syncHistoryState()
    resetZoom()
    fitCenter()
    setNotice('Created new Designer project.')
}

function handleSaveProject() {
    exportProjectJson(
        objects.value,
        projectName.value,
        `${projectName.value.toLowerCase().replace(/\s+/g, '-')}.ffproj`,
        undefined,
        undefined,
        presets.value
    )
    setNotice('Project saved.')
}

function handleOpenProject() {
    projectFileInput.value?.click()
}

async function handleProjectFileLoad(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const parsed = await parseProjectJson(file)
        pushHistory('Open Project')
        objects.value = migrateLegacyGroupsToHierarchy(parsed.objects)
        if (parsed.presets) {
            presets.value = clonePresets(parsed.presets)
        }
        if (parsed.projectName) projectName.value = parsed.projectName
        selectedIds.value = []
        selectedAnchorIndices.value = []
        fitCenter()
        setNotice(`Loaded project "${projectName.value}"`)
    } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Could not open project.')
    } finally {
        input.value = ''
    }
}

function triggerImportSvg() {
    svgFileInput.value?.click()
}

async function handleSvgFileLoad(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const parsed = await parseSvgFile(file)
        const center = getCanvasCenter()
        const id = generateUniqueId('svg')

        const svgObj = makeObject(
            id,
            parsed.name,
            'svg',
            center.x - parsed.width / 2,
            center.y - parsed.height / 2,
            parsed.width,
            parsed.height,
            {
                svgData: parsed.markup,
                fillMode: 'none',
                strokeMode: 'none'
            }
        )

        pushHistory(`Import ${parsed.name}`)
        objects.value.push(svgObj)
        selectedIds.value = [id]
        setNotice(`Imported "${parsed.name}"`)
    } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Failed to import SVG.')
    } finally {
        input.value = ''
    }
}

// Export Modal Handlers
async function handleExportModalAction(
    format: 'svg' | 'png' | 'json',
    scope: 'all' | 'selection',
    scale: number
) {
    const targetObjects = scope === 'selection' ? selectedObjects.value : objects.value
    if (targetObjects.length === 0) {
        setNotice('No objects to export.')
        return
    }

    try {
        if (format === 'svg') {
            exportSvgFile(targetObjects, `${projectName.value}.svg`, objects.value)
            setNotice('SVG exported.')
        } else if (format === 'png') {
            await exportPngFile(targetObjects, `${projectName.value}.png`, scale, objects.value)
            setNotice('PNG image exported.')
        } else if (format === 'json') {
            if (scope === 'selection') {
                exportObjectJson(targetObjects, selectedObject.value?.name || 'object', 'selection.ffobj')
                setNotice('Object exported (.ffobj).')
            } else {
                exportProjectJson(targetObjects, projectName.value, `${projectName.value}.ffproj`, undefined, undefined, presets.value)
                setNotice('Project exported (.ffproj).')
            }
        }
    } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Export failed.')
    }
}

function handleCopySvgCode(scope: 'all' | 'selection') {
    const targetObjects = scope === 'selection' ? selectedObjects.value : objects.value
    const svgCode = generateSvgDocument(targetObjects, objects.value)
    navigator.clipboard.writeText(svgCode)
    setNotice('SVG code copied to clipboard!')
}

// Canvas Zoom & Navigation
function zoomAt(factor: number, clientX: number, clientY: number) {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top

    const nextZoom = Math.min(5, Math.max(0.15, zoom.value * factor))
    const worldX = (x - offset.value.x) / zoom.value
    const worldY = (y - offset.value.y) / zoom.value

    zoom.value = nextZoom
    offset.value = {
        x: x - worldX * nextZoom,
        y: y - worldY * nextZoom
    }
}

function zoomByFactor(factor: number) {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) return
    const rect = el.getBoundingClientRect()
    zoomAt(factor, rect.left + rect.width / 2, rect.top + rect.height / 2)
}

function resetZoom() {
    zoom.value = 1
}

function fitCenter() {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) return
    const rect = el.getBoundingClientRect()
    const bounds = computeCollectiveWorldBounds(visibleObjects.value, objects.value)

    if (bounds && rect.width > 0 && rect.height > 0) {
        const padding = 64
        const availW = Math.max(120, rect.width - padding * 2)
        const availH = Math.max(120, rect.height - padding * 2)
        const nextZoom = Math.min(1.5, Math.max(0.25, Math.min(availW / Math.max(1, bounds.width), availH / Math.max(1, bounds.height))))
        zoom.value = nextZoom
        offset.value = {
            x: rect.width / 2 - (bounds.x + bounds.width / 2) * nextZoom,
            y: rect.height / 2 - (bounds.y + bounds.height / 2) * nextZoom
        }
    } else if (rect.width > 0 && rect.height > 0) {
        zoom.value = 1
        offset.value = { x: rect.width / 2 - 400, y: rect.height / 2 - 300 }
    } else {
        offset.value = { x: 0, y: 0 }
    }
}

function handleCanvasContextMenu(event: MouseEvent) {
    const objId = (event.target as Element | null)?.closest('[data-object-id]')?.getAttribute('data-object-id') || null
    if (objId && !selectedIds.value.includes(objId)) {
        selectObject(objId, false)
    }
    canvasContextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        objectId: objId
    }
}

const canvasContextMenuItems = computed<ContextMenuItem[]>(() => {
    const targetId = canvasContextMenu.value.objectId
    if (targetId) {
        const obj = objects.value.find(o => o.id === targetId)
        const hasParent = obj ? getObjectParentId(obj) !== null : false
        return [
            { id: 'duplicate', label: 'Duplicate', icon: 'content_copy', shortcut: 'Ctrl+D' },
            { id: 'create-preset', label: 'Save Selection as Preset', icon: 'bookmark_add' },
            { id: 'div-hier', divider: true },
            { id: 'parent-selection', label: 'Parent Selection to Last', icon: 'account_tree', shortcut: 'Ctrl+P', disabled: selectedIds.value.length < 2 },
            { id: 'unparent', label: 'Move to Root', icon: 'subdirectory_arrow_left', shortcut: 'Ctrl+Shift+P', disabled: !hasParent && !selectedObjects.value.some(o => getObjectParentId(o) !== null) },
            { id: 'div-order', divider: true },
            { id: 'bring-front', label: 'Bring to Front', icon: 'flip_to_front' },
            { id: 'send-back', label: 'Send to Back', icon: 'flip_to_back' },
            { id: 'div-del', divider: true },
            { id: 'delete', label: 'Delete', icon: 'delete', shortcut: 'Del', danger: true }
        ]
    }
    return [
        { id: 'add-object', label: 'Add Object...', icon: 'add_box' },
        { id: 'paste', label: 'Paste', icon: 'content_paste', shortcut: 'Ctrl+V', disabled: !hasClipboardContent() },
        { id: 'select-all', label: 'Select All', icon: 'select_all', shortcut: 'Ctrl+A', disabled: objects.value.length === 0 },
        { id: 'div-view', divider: true },
        { id: 'fit-view', label: 'Fit View', icon: 'fit_screen', shortcut: 'F' },
        { id: 'reset-zoom', label: 'Reset Zoom (100%)', icon: 'zoom_in' }
    ]
})

function handleCanvasContextMenuSelect(actionId: string) {
    const targetId = canvasContextMenu.value.objectId
    canvasContextMenu.value.visible = false
    if (actionId === 'duplicate') duplicateSelection()
    else if (actionId === 'create-preset') {
        const defaultName = selectedObject.value ? `${selectedObject.value.name} Preset` : `Multi Rig (${selectedObjects.value.length})`
        handleCreatePreset(defaultName, 'General')
    } else if (actionId === 'parent-selection') parentSelectionToLast()
    else if (actionId === 'unparent') unparentSelection()
    else if (actionId === 'bring-front' && targetId) bringToFront(targetId)
    else if (actionId === 'send-back' && targetId) sendToBack(targetId)
    else if (actionId === 'delete') deleteSelection()
    else if (actionId === 'add-object') isAddDialogOpen.value = true
    else if (actionId === 'paste') handlePaste()
    else if (actionId === 'select-all') selectedIds.value = objects.value.map(o => o.id)
    else if (actionId === 'fit-view') fitCenter()
    else if (actionId === 'reset-zoom') resetZoom()
}

// Pointer & Canvas Interaction
function handlePointerDown(event: PointerEvent) {
    // 1. Pan via middle click or Space+click or Pan tool
    if (event.button === 1 || (event.button === 0 && (spacePressed.value || selectedTool.value === 'pan'))) {
        event.preventDefault()
        activeInteraction.value = 'pan'
        interactionStart.value.pointer = { x: event.clientX, y: event.clientY }
        interactionStart.value.offset = { ...offset.value }
        return
    }

    if (event.button !== 0) return

    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) return
    const rect = el.getBoundingClientRect()
    const world = screenToWorld(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        offset.value,
        zoom.value
    )

    // 2. Freeform Pen Tool
    if (selectedTool.value === 'freeform') {
        draft.value = { kind: 'freeform', points: [world], anchors: [] }
        activeInteraction.value = 'draw'
        return
    }

    // 3. Bézier Pen Tool
    if (selectedTool.value === 'pen') {
        if (!draft.value) {
            draft.value = {
                kind: 'pen',
                points: [world],
                anchors: [{
                    id: `pen_a_0`,
                    x: world.x,
                    y: world.y,
                    type: 'smooth',
                    handleIn: null,
                    handleOut: { x: 0, y: 0 }
                }],
                closed: false
            }
            activeInteraction.value = 'pen'
            interactionStart.value.pointer = world
            return
        }

        // Check if user clicked near first anchor to close path
        const first = draft.value.anchors?.[0]
        if (first && Math.hypot(world.x - first.x, world.y - first.y) < 12 / zoom.value && (draft.value.anchors?.length || 0) >= 3) {
            draft.value.closed = true
            finishDraft()
            return
        }

        // Add new anchor and start dragging its handle
        const idx = draft.value.anchors?.length || 0
        const newAnchor: PathAnchor = {
            id: `pen_a_${idx}`,
            x: world.x,
            y: world.y,
            type: 'smooth',
            handleIn: { x: 0, y: 0 },
            handleOut: { x: 0, y: 0 }
        }
        draft.value.anchors?.push(newAnchor)
        draft.value.points.push(world)
        activeInteraction.value = 'pen'
        interactionStart.value.pointer = world
        return
    }

    // 4. Custom polygon vertex placement
    if (draft.value?.kind === 'polygon') {
        draft.value.points.push(world)
        return
    }

    const target = event.target as Element

    // 5. Handle direct control handle dragging in Direct Selection mode
    const handleTypeAttr = target.closest('[data-handle-type]')?.getAttribute('data-handle-type') as 'in' | 'out' | null
    const anchorIdxAttr = target.closest('[data-anchor-index]')?.getAttribute('data-anchor-index')

    if (handleTypeAttr && anchorIdxAttr !== null && selectedObject.value && selectedTool.value === 'pointer') {
        activeInteraction.value = 'handle'
        interactionStart.value.pointer = world
        interactionStart.value.anchorIndex = Number(anchorIdxAttr)
        interactionStart.value.handleType = handleTypeAttr
        interactionStart.value.object = JSON.parse(JSON.stringify(selectedObject.value))
        return
    }

    // 6. Direct anchor clicking / multi-selection / moving
    if (anchorIdxAttr !== null && selectedObject.value && selectedTool.value === 'pointer') {
        const clickedIdx = Number(anchorIdxAttr)
        const isShift = event.shiftKey || event.ctrlKey || event.metaKey

        if (isShift) {
            if (selectedAnchorIndices.value.includes(clickedIdx)) {
                selectedAnchorIndices.value = selectedAnchorIndices.value.filter(i => i !== clickedIdx)
            } else {
                selectedAnchorIndices.value.push(clickedIdx)
            }
        } else {
            if (!selectedAnchorIndices.value.includes(clickedIdx)) {
                selectedAnchorIndices.value = [clickedIdx]
            }
        }

        activeInteraction.value = 'point'
        interactionStart.value.pointer = world
        interactionStart.value.object = JSON.parse(JSON.stringify(selectedObject.value))

        const anchors = ensureAnchors(selectedObject.value)
        interactionStart.value.initialAnchorPositions = selectedAnchorIndices.value.map(idx => ({
            idx,
            x: anchors[idx]?.x || 0,
            y: anchors[idx]?.y || 0
        }))
        return
    }

    // 7. Click on path segment in Direct Selection mode to insert new anchor
    const insertAction = target.closest('[data-action="insert-anchor"]')
    if (insertAction && selectedObject.value && selectedTool.value === 'pointer') {
        const local = toLocalPoint(selectedObject.value, world)
        const anchors = ensureAnchors(selectedObject.value)
        const isClosed = selectedObject.value.closed ?? ['polygon', 'star'].includes(selectedObject.value.kind)
        const { anchors: newAnchors, index } = insertAnchorIntoBezierPath(anchors, local, isClosed)

        pushHistory('Insert Vector Anchor')
        selectedObject.value.anchors = newAnchors
        selectedAnchorIndices.value = [index]
        setNotice('Anchor inserted with curve preservation.')
        return
    }

    // 8. Transform Handle interaction (Rotate or Scale - single OR multi-selection)
    const handleAttr = target.closest('[data-handle]')?.getAttribute('data-handle')
    if (handleAttr && selectedObjects.value.length > 0 && selectedTool.value !== 'pointer') {
        const bounds = computeCollectiveWorldBounds(selectedObjects.value, objects.value)
        if (!bounds) return

        const movableIds = filterTopMostSelectedIds(selectedIds.value, objects.value).filter(id => {
            const o = objects.value.find(item => item.id === id)
            return o && !o.locked && !isAncestorLocked(o, objects.value)
        })
        if (movableIds.length === 0) {
            setNotice('Selected object(s) are locked.')
            return
        }

        interactionStart.value.pointer = world
        interactionStart.value.objectsSnapshot = cloneDesignerObjects(objects.value)
        interactionStart.value.topMostSelectedIds = movableIds
        interactionStart.value.selectionBoundsStart = bounds
        interactionStart.value.wasDragMoved = false
        interactionStart.value.clickedPendingCollapseId = null
        interactionStart.value.object = selectedObject.value
            ? cloneDesignerObjects([selectedObject.value])[0]
            : null

        if (handleAttr === 'rotate') {
            activeInteraction.value = 'rotate'
            const cx = bounds.x + bounds.width / 2
            const cy = bounds.y + bounds.height / 2
            interactionStart.value.startAngle = (Math.atan2(world.y - cy, world.x - cx) * 180) / Math.PI
            return
        }

        activeInteraction.value = 'scale'
        interactionStart.value.handle = handleAttr
        return
    }

    // 9. Click on an object
    const objectId = target.closest('[data-object-id]')?.getAttribute('data-object-id')
    if (objectId) {
        const obj = objects.value.find(o => o.id === objectId)
        if (!obj) return

        const isAdditive = event.shiftKey || event.ctrlKey || event.metaKey
        const alreadyInMulti = !isAdditive && selectedIds.value.length > 1 && selectedIds.value.includes(objectId)

        if (alreadyInMulti) {
            // Preserve multi-selection for immediate dragging; collapse only if released without drag
            interactionStart.value.clickedPendingCollapseId = objectId
        } else {
            interactionStart.value.clickedPendingCollapseId = null
            selectObject(objectId, isAdditive)
        }

        if (obj.locked || isAncestorLocked(obj, objects.value)) return

        if (selectedTool.value === 'pointer') {
            // In pointer mode, select the single object so its anchors become visible
            if (alreadyInMulti) selectObject(objectId, false)
            ensureAnchors(obj)
            return
        }

        const movableIds = filterTopMostSelectedIds(selectedIds.value, objects.value).filter(id => {
            const o = objects.value.find(item => item.id === id)
            return o && !o.locked && !isAncestorLocked(o, objects.value)
        })
        if (movableIds.length === 0) return

        // Initiate Move (world-space translation without double-transforming descendants)
        activeInteraction.value = 'move'
        interactionStart.value.pointer = world
        interactionStart.value.wasDragMoved = false
        interactionStart.value.objectsSnapshot = cloneDesignerObjects(objects.value)
        interactionStart.value.topMostSelectedIds = movableIds
        interactionStart.value.selectionBoundsStart = computeCollectiveWorldBounds(selectedObjects.value, objects.value)
        interactionStart.value.object = cloneDesignerObjects([obj])[0]
        return
    }

    // 10. Click on empty canvas: initiate Marquee Box Selection
    if (selectedTool.value === 'pointer' && selectedObject.value) {
        // Anchor marquee selection
        activeInteraction.value = 'anchor-marquee'
        marqueeStart.value = world
        marqueeBox.value = { x: world.x, y: world.y, width: 0, height: 0 }
        return
    }

    if (selectedTool.value === 'select') {
        // Object marquee selection
        activeInteraction.value = 'marquee'
        marqueeStart.value = world
        marqueeBox.value = { x: world.x, y: world.y, width: 0, height: 0 }
        selectedIds.value = []
        selectedAnchorIndices.value = []
    }
}

function handlePointerMove(event: PointerEvent) {
    if (!activeInteraction.value) return

    // Pan
    if (activeInteraction.value === 'pan') {
        offset.value = {
            x: interactionStart.value.offset.x + event.clientX - interactionStart.value.pointer.x,
            y: interactionStart.value.offset.y + event.clientY - interactionStart.value.pointer.y
        }
        return
    }

    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) return
    const rect = el.getBoundingClientRect()
    const world = screenToWorld(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        offset.value,
        zoom.value
    )

    // Freeform Drawing
    if (activeInteraction.value === 'draw' && draft.value?.kind === 'freeform') {
        draft.value.points.push(world)
        return
    }

    // Bézier Pen Handle dragging during placement
    if (activeInteraction.value === 'pen' && draft.value?.anchors) {
        const lastAnchor = draft.value.anchors[draft.value.anchors.length - 1]
        if (lastAnchor) {
            const hx = world.x - lastAnchor.x
            const hy = world.y - lastAnchor.y
            lastAnchor.handleOut = { x: hx, y: hy }
            lastAnchor.handleIn = { x: -hx, y: -hy }
        }
        return
    }

    // Marquee Box Selection (Object or Anchor)
    if ((activeInteraction.value === 'marquee' || activeInteraction.value === 'anchor-marquee') && marqueeStart.value) {
        const x = Math.min(marqueeStart.value.x, world.x)
        const y = Math.min(marqueeStart.value.y, world.y)
        const width = Math.abs(world.x - marqueeStart.value.x)
        const height = Math.abs(world.y - marqueeStart.value.y)
        marqueeBox.value = { x, y, width, height }
        return
    }

    const dx = world.x - interactionStart.value.pointer.x
    const dy = world.y - interactionStart.value.pointer.y
    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) {
        interactionStart.value.wasDragMoved = true
    }

    // Move Single or Multiple Objects (hierarchy-safe: children move automatically with parent)
    if (activeInteraction.value === 'move') {
        objects.value = applyCollectiveWorldTranslation(
            objects.value,
            interactionStart.value.objectsSnapshot,
            interactionStart.value.topMostSelectedIds,
            dx,
            dy
        )
        return
    }

    // Scale / Resize (single root object adjusts width/height cleanly; multi or parented applies collective world matrix delta)
    if (activeInteraction.value === 'scale') {
        const handle = interactionStart.value.handle
        const topIds = interactionStart.value.topMostSelectedIds
        const orig = interactionStart.value.object
        const targetObj = orig ? objects.value.find(o => o.id === orig.id) : null

        if (topIds.length === 1 && orig && targetObj && !getObjectParentId(targetObj)) {
            const horizontal = handle.includes('e') ? dx : handle.includes('w') ? -dx : 0
            const vertical = handle.includes('s') ? dy : handle.includes('n') ? -dy : 0

            const newW = Math.max(8, orig.width + horizontal)
            const newH = Math.max(8, orig.height + vertical)

            targetObj.x = handle.includes('w') ? orig.x + orig.width - newW : orig.x
            targetObj.y = handle.includes('n') ? orig.y + orig.height - newH : orig.y
            targetObj.width = newW
            targetObj.height = newH

            const scaleX = newW / Math.max(1, orig.width)
            const scaleY = newH / Math.max(1, orig.height)

            if (targetObj.anchors && targetObj.anchors.length > 0) {
                targetObj.anchors = orig.anchors?.map(a => ({
                    ...a,
                    x: a.x * scaleX,
                    y: a.y * scaleY,
                    handleIn: a.handleIn ? { x: a.handleIn.x * scaleX, y: a.handleIn.y * scaleY } : null,
                    handleOut: a.handleOut ? { x: a.handleOut.x * scaleX, y: a.handleOut.y * scaleY } : null
                }))
            }
            if (targetObj.points && targetObj.points.length > 0) {
                targetObj.points = orig.points.map(p => ({ x: p.x * scaleX, y: p.y * scaleY }))
            }
            return
        }

        const b = interactionStart.value.selectionBoundsStart
        if (!b) return
        const anchorX = handle.includes('w') ? b.x + b.width : handle.includes('e') ? b.x : b.x + b.width / 2
        const anchorY = handle.includes('n') ? b.y + b.height : handle.includes('s') ? b.y : b.y + b.height / 2

        const newW = handle.includes('e')
            ? Math.max(10, b.width + dx)
            : handle.includes('w')
                ? Math.max(10, b.width - dx)
                : b.width
        const newH = handle.includes('s')
            ? Math.max(10, b.height + dy)
            : handle.includes('n')
                ? Math.max(10, b.height - dy)
                : b.height

        const sx = newW / Math.max(1, b.width)
        const sy = newH / Math.max(1, b.height)
        const worldScaleMat = makeWorldScaleMatrixAround(anchorX, anchorY, sx, sy)
        objects.value = applyCollectiveWorldMatrixDelta(
            objects.value,
            interactionStart.value.objectsSnapshot,
            topIds,
            worldScaleMat
        )
        return
    }

    // Rotate Single or Multiple Objects
    if (activeInteraction.value === 'rotate') {
        const b = interactionStart.value.selectionBoundsStart
        if (!b) return
        const cx = b.x + b.width / 2
        const cy = b.y + b.height / 2
        const currentAngle = (Math.atan2(world.y - cy, world.x - cx) * 180) / Math.PI
        const angleDiff = currentAngle - interactionStart.value.startAngle

        const topIds = interactionStart.value.topMostSelectedIds
        const orig = interactionStart.value.object
        const targetObj = orig ? objects.value.find(o => o.id === orig.id) : null

        if (topIds.length === 1 && orig && targetObj) {
            targetObj.rotation = Math.round((orig.rotation + angleDiff) % 360)
            return
        }

        const worldRotMat = makeWorldRotationMatrixAround(cx, cy, angleDiff)
        objects.value = applyCollectiveWorldMatrixDelta(
            objects.value,
            interactionStart.value.objectsSnapshot,
            topIds,
            worldRotMat
        )
        return
    }

    const orig = interactionStart.value.object
    if (!orig) return
    const targetObj = objects.value.find(o => o.id === orig.id)
    if (!targetObj) return

    // Move Selected Anchors (Direct Selection mode)
    if (activeInteraction.value === 'point' && targetObj.anchors) {
        const localCurrent = toLocalPoint(targetObj, world, objects.value)
        const localStart = toLocalPoint(targetObj, interactionStart.value.pointer, objects.value)
        const localDx = localCurrent.x - localStart.x
        const localDy = localCurrent.y - localStart.y

        for (const item of interactionStart.value.initialAnchorPositions) {
            const a = targetObj.anchors[item.idx]
            if (a) {
                a.x = Math.round((item.x + localDx) * 10) / 10
                a.y = Math.round((item.y + localDy) * 10) / 10
            }
        }
        targetObj.points = targetObj.anchors.map(a => ({ x: a.x, y: a.y }))
        return
    }

    // Drag Bézier Control Handle
    if (activeInteraction.value === 'handle' && targetObj.anchors) {
        const a = targetObj.anchors[interactionStart.value.anchorIndex]
        if (a) {
            const local = toLocalPoint(targetObj, world, objects.value)
            const handleKey = interactionStart.value.handleType === 'in' ? 'handleIn' : 'handleOut'
            a[handleKey] = {
                x: Math.round((local.x - a.x) * 10) / 10,
                y: Math.round((local.y - a.y) * 10) / 10
            }
            applyAnchorHandleConstraints(a, interactionStart.value.handleType as 'in' | 'out')
        }
        return
    }
}

function handlePointerUp() {
    if (
        activeInteraction.value === 'move' &&
        !interactionStart.value.wasDragMoved &&
        interactionStart.value.clickedPendingCollapseId
    ) {
        selectObject(interactionStart.value.clickedPendingCollapseId, false)
        interactionStart.value.clickedPendingCollapseId = null
        activeInteraction.value = null
        return
    }
    interactionStart.value.clickedPendingCollapseId = null

    // Commit single undo snapshot only when something moved/changed or transform handles dragged
    if (
        activeInteraction.value &&
        !['pan', 'marquee', 'anchor-marquee'].includes(activeInteraction.value) &&
        (activeInteraction.value !== 'move' || interactionStart.value.wasDragMoved)
    ) {
        pushHistory('Canvas Transformation')
    }

    // Finish freeform pen drawing with intelligent optimization
    if (activeInteraction.value === 'draw' && draft.value?.kind === 'freeform') {
        finishDraft()
    }

    // Resolve Object Marquee Selection (box intersection in world coordinates)
    if (activeInteraction.value === 'marquee' && marqueeBox.value) {
        const box = marqueeBox.value
        if (box.width > 4 || box.height > 4) {
            const inside = objects.value.filter(o => {
                if (o.kind === 'group' || o.hidden || isAncestorHidden(o, objects.value)) return false
                const b = computeWorldBounds(o, objects.value)
                return doesBoxIntersect(b, box)
            })
            selectedIds.value = inside.map(o => o.id)
            if (inside.length > 0) {
                setNotice(`Selected ${inside.length} object(s).`)
            }
        }
        marqueeBox.value = null
        marqueeStart.value = null
    }

    // Resolve Anchor Marquee Selection
    if (activeInteraction.value === 'anchor-marquee' && marqueeBox.value && selectedObject.value) {
        const box = marqueeBox.value
        const anchors = ensureAnchors(selectedObject.value)
        const insideIndices: number[] = []

        anchors.forEach((a, idx) => {
            const worldPt = toWorldPoint(selectedObject.value!, a, objects.value)
            if (
                worldPt.x >= box.x &&
                worldPt.y >= box.y &&
                worldPt.x <= box.x + box.width &&
                worldPt.y <= box.y + box.height
            ) {
                insideIndices.push(idx)
            }
        })

        selectedAnchorIndices.value = insideIndices
        marqueeBox.value = null
        marqueeStart.value = null
        if (insideIndices.length > 0) {
            setNotice(`Selected ${insideIndices.length} anchors.`)
        }
    }

    if (activeInteraction.value !== 'pen') {
        activeInteraction.value = null
    }
}

function handleWheel(event: WheelEvent) {
    const factor = event.deltaY < 0 ? 1.1 : 0.9
    zoomAt(factor, event.clientX, event.clientY)
}

// Global Keyboard Shortcuts (guarded cleanly by props.isActive)
function handleKeyDown(event: KeyboardEvent) {
    if (!props.isActive) return

    const target = event.target as HTMLElement | null
    const isEditing = target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable)

    if (event.code === 'Space' && !isEditing) {
        spacePressed.value = true
        event.preventDefault()
    }

    if (!isEditing) {
        const hasMod = event.ctrlKey || event.metaKey || event.altKey
        // Tool & Navigation Shortcuts (without Ctrl/Meta/Alt)
        if (!hasMod) {
            if (event.key === 'v' || event.key === 'V') selectedTool.value = 'select'
            else if (event.key === 'a' || event.key === 'A') selectedTool.value = 'pointer'
            else if (event.key === 'r' || event.key === 'R') handleAddObject('rect')
            else if (event.key === 'o' || event.key === 'O') handleAddObject('ellipse')
            else if (event.key === 'l' || event.key === 'L') handleAddObject('line')
            else if (event.key === 'p' || event.key === 'P') selectedTool.value = 'pen'
            else if (event.key === 'b' || event.key === 'B') selectedTool.value = 'freeform'
            else if (event.key === 't' || event.key === 'T') handleAddObject('text')
            else if (event.key === 'h' || event.key === 'H') selectedTool.value = 'pan'
            else if (event.key === 'f' || event.key === 'F') fitCenter()
        }

        // Edit Shortcuts
        if (event.key === 'Escape') {
            canvasContextMenu.value.visible = false
            if (draft.value) cancelDraft()
            else if (selectedAnchorIndices.value.length > 0) selectedAnchorIndices.value = []
            else selectedIds.value = []
        }

        if (event.key === 'Enter') {
            if (draft.value) finishDraft()
        }

        if (event.key === 'Delete' || event.key === 'Backspace') {
            if (selectedTool.value === 'pointer' && selectedAnchorIndices.value.length > 0) {
                handleDeleteSelectedAnchors()
            } else {
                deleteSelection()
            }
        }

        // Ctrl / Meta Combos
        if (event.ctrlKey || event.metaKey) {
            const k = event.key.toLowerCase()
            if (k === 'z') {
                event.preventDefault()
                if (event.shiftKey) handleRedo()
                else handleUndo()
            } else if (k === 'y') {
                event.preventDefault()
                handleRedo()
            } else if (k === 'c') {
                event.preventDefault()
                handleCopy()
            } else if (k === 'v') {
                event.preventDefault()
                handlePaste()
            } else if (k === 'd') {
                event.preventDefault()
                duplicateSelection()
            } else if (k === 'p') {
                event.preventDefault()
                if (event.shiftKey) unparentSelection()
                else parentSelectionToLast()
            } else if (k === 'n') {
                event.preventDefault()
                handleNewProject()
            } else if (k === 'o') {
                event.preventDefault()
                handleOpenProject()
            } else if (k === 'a') {
                event.preventDefault()
                if (event.shiftKey) {
                    selectedIds.value = []
                } else if (selectedTool.value === 'pointer' && selectedObject.value?.anchors) {
                    selectedAnchorIndices.value = selectedObject.value.anchors.map((_, i) => i)
                } else {
                    selectedIds.value = objects.value.filter(o => o.kind !== 'group').map(o => o.id)
                }
            } else if (k === 's') {
                event.preventDefault()
                handleSaveProject()
            } else if (k === '=' || k === '+') {
                event.preventDefault()
                zoomByFactor(1.2)
            } else if (k === '-') {
                event.preventDefault()
                zoomByFactor(1 / 1.2)
            }
        }

        // Arrow Keys Nudge
        if (selectedIds.value.length > 0 && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
            event.preventDefault()
            const delta = event.shiftKey ? 10 : 1
            const sign = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
            const dx = event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? sign * delta : 0
            const dy = event.key === 'ArrowUp' || event.key === 'ArrowDown' ? sign * delta : 0

            if (selectedTool.value === 'pointer' && selectedAnchorIndices.value.length > 0 && selectedObject.value?.anchors) {
                pushHistory('Nudge Anchors')
                const axis = dx !== 0 ? 'x' : 'y'
                const val = dx !== 0 ? dx : dy
                for (const idx of selectedAnchorIndices.value) {
                    const a = selectedObject.value.anchors[idx]
                    if (a) a[axis] += val
                }
            } else {
                const topIds = filterTopMostSelectedIds(selectedIds.value, objects.value)
                pushHistory('Nudge Selection')
                objects.value = applyCollectiveWorldTranslation(
                    objects.value,
                    cloneDesignerObjects(objects.value),
                    topIds,
                    dx,
                    dy
                )
            }
        }
    }
}

function handleKeyUp(event: KeyboardEvent) {
    if (!props.isActive) return
    if (event.code === 'Space') spacePressed.value = false
}

function handleWindowBlur() {
    spacePressed.value = false
}

watch(() => props.isActive, active => {
    if (!active) {
        spacePressed.value = false
        canvasContextMenu.value.visible = false
    }
})

onMounted(() => {
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleWindowBlur)
    fitCenter()
})

onBeforeUnmount(() => {
    document.removeEventListener('keydown', handleKeyDown)
    document.removeEventListener('keyup', handleKeyUp)
    window.removeEventListener('blur', handleWindowBlur)
})
</script>

<template>
    <main class="flex h-screen min-h-[560px] flex-col overflow-hidden bg-background text-text">
        <!-- Top Application Header -->
        <CompHeader
            v-model:project-name="projectName"
            :can-undo="canUndo"
            :can-redo="canRedo"
            :zoom="zoom"
            :notice="notice"
            @undo="handleUndo"
            @redo="handleRedo"
            @new-project="handleNewProject"
            @save-project="handleSaveProject"
            @open-project="handleOpenProject"
            @import-svg="triggerImportSvg"
            @open-export="isExportModalOpen = true"
            @open-shortcuts="isShortcutsModalOpen = true"
            @switch-mode="emit('switch-mode', $event)"
            @zoom-in="zoomByFactor(1.2)"
            @zoom-out="zoomByFactor(1 / 1.2)"
            @reset-zoom="resetZoom"
            @fit-view="fitCenter"
        />

        <!-- Secondary Toolbar Strip -->
        <CompToolbar
            :tool="selectedTool"
            :is-drawing="Boolean(draft)"
            v-model:freeform-quality="freeformQuality"
            @tool-change="selectedTool = $event"
            @request-add="isAddDialogOpen = true"
            @finish-drawing="finishDraft"
            @cancel-drawing="cancelDraft"
        />

        <!-- Main Workspace Shell: Left Objects Hierarchy | Center Canvas | Right Properties & Presets -->
        <section class="flex min-h-0 flex-1 overflow-hidden">
            <!-- Left: Hierarchical Objects Panel -->
            <CompObjectTree
                v-if="showLeftPanel"
                :objects="objects"
                :selected-ids="selectedIds"
                hierarchy-mode
                collapsible
                @select="selectObject"
                @request-add="isAddDialogOpen = true"
                @toggle-hidden="toggleHidden"
                @toggle-locked="toggleLocked"
                @rename="renameObject"
                @reparent="handleReparentObject"
                @parent-selection="parentSelectionToLast"
                @unparent-selection="unparentSelection"
                @reorder="reorderSelection"
                @reorder-relative="reorderRelative"
                @bring-front="bringToFront"
                @send-back="sendToBack"
                @delete="deleteSingleObject"
                @duplicate="duplicateSingleObject"
                @collapse="showLeftPanel = false"
            />
            <button
                v-else
                type="button"
                class="flex w-7 shrink-0 flex-col items-center justify-center border-r border-border bg-surface text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Expand Objects Hierarchy"
                @click="showLeftPanel = true"
            >
                <span class="material-icons text-base">chevron_right</span>
                <span class="[writing-mode:vertical-rl] rotate-180 text-[10px] font-semibold uppercase tracking-wider mt-2">Layers</span>
            </button>

            <!-- Center: Interactive Vector Canvas with Hierarchical Transforms & Direct Anchor Editing -->
            <CompCanvas
                ref="canvasCompRef"
                :objects="objects"
                :visible-objects="visibleObjects"
                :selected-ids="selectedIds"
                :selected-object="selectedObject"
                :selection-bounds="selectionBounds"
                :selected-anchor-indices="selectedAnchorIndices"
                :zoom="zoom"
                :offset="offset"
                :tool="selectedTool"
                :interaction="activeInteraction"
                :draft="draft"
                :marquee-box="marqueeBox"
                hierarchical-transforms
                @pointerdown="handlePointerDown"
                @pointermove="handlePointerMove"
                @pointerup="handlePointerUp"
                @wheel="handleWheel"
                @context-menu="handleCanvasContextMenu"
                @finish-drawing="finishDraft"
                @zoom-in="zoomByFactor(1.2)"
                @zoom-out="zoomByFactor(1 / 1.2)"
                @reset-zoom="resetZoom"
                @fit-center="fitCenter"
            />

            <!-- Right: Properties, Hierarchy & Preset Library Inspector -->
            <CompProperties
                :selected-object="selectedObject"
                :selected-objects="selectedObjects"
                :all-objects="objects"
                :selection-bounds="selectionBounds"
                :selected-count="selectedIds.length"
                :selected-anchor-indices="selectedAnchorIndices"
                :tool="selectedTool"
                :width="selectedObject ? Math.round(selectedObject.width) : 0"
                :height="selectedObject ? Math.round(selectedObject.height) : 0"
                :presets="presets"
                @update:width="setDimension('width', $event)"
                @update:height="setDimension('height', $event)"
                @update-property="updateProperty"
                @update-world-position="updateWorldPosition"
                @reparent="handleReparentObject"
                @parent-selection="parentSelectionToLast"
                @unparent-selection="unparentSelection"
                @set-anchor-type="handleSetAnchorType"
                @align-anchors="handleAlignAnchors"
                @distribute-anchors="handleDistributeAnchors"
                @delete-selected-anchors="handleDeleteSelectedAnchors"
                @optimize-path="handleOptimizePath"
                @align="handleAlignment"
                @delete="deleteSelection"
                @duplicate="duplicateSelection"
                @export-selection="isExportModalOpen = true"
                @create-preset="handleCreatePreset"
                @apply-preset="handleOpenApplyPreset"
                @insert-preset="handleInsertPreset"
                @rename-preset="handleRenamePreset"
                @duplicate-preset="handleDuplicatePreset"
                @delete-preset="handleDeletePreset"
            />
        </section>

        <!-- Modals, Context Menus, and Hidden Inputs -->
        <CompAddObjectDialog
            v-model="isAddDialogOpen"
            @create="handleAddObject"
            @import-svg="triggerImportSvg"
        />

        <CompDeleteParentModal
            v-model="isDeleteParentModalOpen"
            :target-names="deleteModalTargetNames"
            :children-count="deleteModalChildCount"
            @confirm="executeDeleteWithPolicy(pendingDeleteIds, $event)"
        />

        <CompApplyPresetModal
            v-model="isApplyPresetModalOpen"
            :preset="activePresetForApply"
            :all-objects="objects"
            :selected-objects="selectedObjects"
            @apply="handleConfirmApplyPreset"
            @insert-new="handleInsertPreset"
        />

        <CompContextMenu
            :visible="canvasContextMenu.visible"
            :x="canvasContextMenu.x"
            :y="canvasContextMenu.y"
            :title="canvasContextMenu.objectId ? 'Object' : 'Canvas'"
            :items="canvasContextMenuItems"
            @select="handleCanvasContextMenuSelect"
            @close="canvasContextMenu.visible = false"
        />

        <CompExportModal
            v-model="isExportModalOpen"
            :has-selection="selectedIds.length > 0"
            :selected-count="selectedIds.length"
            @export="handleExportModalAction"
            @copy-svg="handleCopySvgCode"
        />

        <CompShortcutsModal
            v-model="isShortcutsModalOpen"
        />

        <input
            ref="svgFileInput"
            v-show="false"
            type="file"
            accept=".svg,image/svg+xml"
            @change="handleSvgFileLoad"
        />
        <input
            ref="projectFileInput"
            v-show="false"
            type="file"
            accept=".ffproj,.ffobj,.json,application/json"
            @change="handleProjectFileLoad"
        />
    </main>
</template>
