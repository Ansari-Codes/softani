<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type {
    BoundingBox,
    DesignerObject,
    DraftPath,
    Interaction,
    PathAnchor,
    Point,
    Tool
} from '../types'
import type {
    ProjectAsset,
    SceneBackground,
    SceneCameraState
} from '@/app/animator/types'
import {
    ensureAnchors,
    pathAnchorsToSvgPath
} from '@/funcs/bezier.fun'
import {
    getWorldCorners,
    getWorldMatrix,
    getWorldOpacity,
    isAncestorHidden,
    isAncestorLocked,
    transformPoint
} from '@/funcs/hierarchy.fun'
import {
    backgroundFitToPreserveAspectRatio,
    cameraContentSvgTransform,
    cameraFrameOverlaySvgTransform,
    gridBackgroundStyle,
    getLinearGradientCoordinates,
    isCameraIdentity,
    paintValue,
    pointsToString,
    renderObjectPathD,
    worldSvgTransform
} from '@/funcs/rendering.fun'

export interface OnionSkinLayer {
    frame: number
    tint: string
    opacity: number
    objects: DesignerObject[]
}

const props = withDefaults(defineProps<{
    objects: DesignerObject[]
    visibleObjects: DesignerObject[]
    selectedIds: string[]
    selectedObject: DesignerObject | null
    selectionBounds: BoundingBox | null
    selectedAnchorIndices?: number[]
    zoom: number
    offset: Point
    tool?: Tool
    interaction?: Interaction
    draft?: DraftPath | null
    marqueeBox?: BoundingBox | null
    stageWidth?: number
    stageHeight?: number
    showStage?: boolean
    hierarchicalTransforms?: boolean
    sceneBackground?: SceneBackground
    assets?: Record<string, ProjectAsset>
    camera?: SceneCameraState
    cameraViewEnabled?: boolean
    onionSkins?: OnionSkinLayer[]
    showEmptyPlaceholder?: boolean
}>(), {
    selectedAnchorIndices: () => [],
    tool: 'select',
    interaction: null,
    draft: null,
    marqueeBox: null,
    stageWidth: 800,
    stageHeight: 600,
    showStage: true,
    hierarchicalTransforms: false,
    cameraViewEnabled: false,
    onionSkins: () => [],
    showEmptyPlaceholder: true
})

const emit = defineEmits<{
    pointerdown: [event: PointerEvent]
    pointermove: [event: PointerEvent]
    pointerup: [event: PointerEvent]
    wheel: [event: WheelEvent]
    'context-menu': [event: MouseEvent]
    'finish-drawing': []
    'zoom-in': []
    'zoom-out': []
    'reset-zoom': []
    'fit-center': []
}>()

const uid = useId()
const gradPrefix = `${uid}-`
const stageClipId = `stage-artboard-clip-${uid}`
const cameraWorldClipId = `camera-world-clip-${uid}`
const checkerPatternId = `stage-checkerboard-pattern-${uid}`

const canvasElement = ref<HTMLElement | null>(null)
const svgElement = ref<SVGSVGElement | null>(null)

defineExpose({
    getCanvasElement: () => canvasElement.value
})

const worldTransform = computed(() =>
    `translate(${props.offset.x} ${props.offset.y}) scale(${props.zoom})`
)

const gridStyle = computed(() =>
    gridBackgroundStyle(props.zoom, props.offset)
)

const cursorClass = computed(() => {
    if (props.interaction === 'pan') return 'cursor-grabbing'
    if (props.tool === 'pan') return 'cursor-grab'
    if (props.tool === 'select') return 'cursor-default'
    if (props.tool === 'pointer') return 'cursor-crosshair'
    if (['rect', 'ellipse', 'polygon', 'star', 'line', 'curve', 'pen', 'freeform'].includes(props.tool)) return 'cursor-crosshair'
    if (props.tool === 'text') return 'cursor-text'
    return 'cursor-default'
})

interface HandleInfo {
    id: string
    x: number
    y: number
    cursor: string
}

const resizeHandles = computed<HandleInfo[]>(() => {
    if (!props.selectionBounds) return []
    const b = props.selectionBounds
    return [
        { id: 'nw', x: b.x, y: b.y, cursor: 'cursor-nwse-resize' },
        { id: 'n', x: b.x + b.width / 2, y: b.y, cursor: 'cursor-ns-resize' },
        { id: 'ne', x: b.x + b.width, y: b.y, cursor: 'cursor-nesw-resize' },
        { id: 'w', x: b.x, y: b.y + b.height / 2, cursor: 'cursor-ew-resize' },
        { id: 'e', x: b.x + b.width, y: b.y + b.height / 2, cursor: 'cursor-ew-resize' },
        { id: 'sw', x: b.x, y: b.y + b.height, cursor: 'cursor-nesw-resize' },
        { id: 's', x: b.x + b.width / 2, y: b.y + b.height, cursor: 'cursor-ns-resize' },
        { id: 'se', x: b.x + b.width, y: b.y + b.height, cursor: 'cursor-nwse-resize' }
    ]
})

// Current editable anchors for direct selection mode
const activeAnchors = computed<PathAnchor[]>(() => {
    if (!props.selectedObject) return []
    return ensureAnchors(props.selectedObject)
})

function handlePointerDown(event: PointerEvent) {
    if (event.button === 0 || event.button === 1) {
        svgElement.value?.setPointerCapture(event.pointerId)
    }
    emit('pointerdown', event)
}

function handlePointerMove(event: PointerEvent) {
    emit('pointermove', event)
}

function handlePointerUp(event: PointerEvent) {
    emit('pointerup', event)
}

function handleDoubleClick() {
    emit('finish-drawing')
}

// Generates diamond SVG points for symmetric anchors
function diamondPoints(cx: number, cy: number, size: number): string {
    const r = size / 2
    return `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`
}

const resolvedBgImageUrl = computed(() => {
    const bg = props.sceneBackground
    if (!bg || bg.type !== 'image') return undefined
    return bg.imageDataUrl || (bg.imageAssetId ? props.assets?.[bg.imageAssetId]?.dataUrl : undefined)
})

const resolvedBgAsset = computed(() => {
    const bg = props.sceneBackground
    if (!bg || !bg.imageAssetId) return undefined
    return props.assets?.[bg.imageAssetId]
})

const activeCameraTransform = computed(() => {
    if (!props.camera || !props.cameraViewEnabled || isCameraIdentity(props.camera)) return undefined
    return cameraContentSvgTransform(props.camera, props.stageWidth, props.stageHeight)
})

const overlayScale = computed(() => {
    const camZoom = props.cameraViewEnabled && props.camera
        ? Math.max(0.05, props.camera.zoom || 1)
        : 1
    return props.zoom * camZoom
})

const cameraOverlayTransform = computed(() => {
    if (!props.camera) return undefined
    return cameraFrameOverlaySvgTransform(props.camera, props.stageWidth, props.stageHeight)
})

const onionSkinClipPath = computed(() => {
    if (!props.showStage || props.cameraViewEnabled) return undefined
    return props.camera ? `url(#${cameraWorldClipId})` : `url(#${stageClipId})`
})

const selectedItems = computed(() =>
    props.objects.filter(o => props.selectedIds.includes(o.id))
)

const canTransformSelection = computed(() =>
    selectedItems.value.some(o =>
        props.hierarchicalTransforms ? !isAncestorLocked(o, props.objects) : !o.locked
    )
)

function objectCornerPolygon(obj: DesignerObject): string {
    const corners = getWorldCorners(obj, props.objects)
    return corners.map(c => `${c.x},${c.y}`).join(' ')
}

function getSelectedWorldPivot(obj: DesignerObject): Point {
    const px = obj.width * (obj.pivotX !== undefined ? obj.pivotX : 0.5)
    const py = obj.height * (obj.pivotY !== undefined ? obj.pivotY : 0.5)
    if (!props.hierarchicalTransforms) {
        const b = props.selectionBounds
        if (b) {
            return {
                x: b.x + b.width * (obj.pivotX !== undefined ? obj.pivotX : 0.5),
                y: b.y + b.height * (obj.pivotY !== undefined ? obj.pivotY : 0.5)
            }
        }
        return { x: obj.x + px, y: obj.y + py }
    }
    return transformPoint(getWorldMatrix(obj, props.objects), { x: px, y: py })
}

function visibleOnionObjects(layerObjects: DesignerObject[]): DesignerObject[] {
    return layerObjects.filter(
        o => !o.hidden && o.kind !== 'group' && !isAncestorHidden(o, layerObjects)
    )
}

function resolveImageHref(obj: DesignerObject): string | undefined {
    return obj.imageData || (obj.imageAssetId ? props.assets?.[obj.imageAssetId]?.dataUrl : undefined)
}
</script>

<template>
    <div
        ref="canvasElement"
        class="relative min-h-0 flex-1 overflow-hidden bg-canvas select-none"
        :class="cursorClass"
        @wheel.prevent="emit('wheel', $event)"
        @contextmenu.prevent="emit('context-menu', $event)"
    >
        <!-- Background Grid -->
        <div
            class="pointer-events-none absolute inset-0"
            :style="{
                backgroundImage: 'radial-gradient(circle, #b8c9d9 1.2px, transparent 1.2px)',
                ...gridStyle
            }"
        />

        <!-- Main SVG Canvas Stage -->
        <svg
            ref="svgElement"
            class="absolute inset-0 size-full select-none"
            xmlns="http://www.w3.org/2000/svg"
            @pointerdown="handlePointerDown"
            @pointermove="handlePointerMove"
            @pointerup="handlePointerUp"
            @pointercancel="handlePointerUp"
            @dblclick="handleDoubleClick"
        >
            <g :transform="worldTransform">
                <!-- Gradients & Patterns Definition -->
                <defs>
                    <pattern
                        :id="checkerPatternId"
                        width="16"
                        height="16"
                        patternUnits="userSpaceOnUse"
                    >
                        <rect width="16" height="16" fill="#FFFFFF" />
                        <rect width="8" height="8" fill="#E2E8F0" />
                        <rect x="8" y="8" width="8" height="8" fill="#E2E8F0" />
                    </pattern>

                    <clipPath :id="stageClipId">
                        <rect x="0" y="0" :width="stageWidth" :height="stageHeight" />
                    </clipPath>

                    <clipPath :id="cameraWorldClipId">
                        <rect
                            x="0"
                            y="0"
                            :width="stageWidth"
                            :height="stageHeight"
                            :transform="cameraOverlayTransform"
                        />
                    </clipPath>

                    <template v-for="obj in visibleObjects" :key="`${obj.id}-gradients`">
                        <linearGradient
                            :id="`${gradPrefix}${obj.id}-fill-gradient`"
                            v-bind="getLinearGradientCoordinates(obj.gradientAngle || 45)"
                        >
                            <template v-if="obj.gradientStops && obj.gradientStops.length > 0">
                                <stop
                                    v-for="(st, sIdx) in obj.gradientStops"
                                    :key="sIdx"
                                    :offset="`${Math.round(st.offset * 100)}%`"
                                    :stop-color="st.color"
                                    :stop-opacity="st.opacity !== undefined ? st.opacity : 1"
                                />
                            </template>
                            <template v-else>
                                <stop offset="0%" :stop-color="obj.fill" />
                                <stop offset="100%" stop-color="#C084FC" />
                            </template>
                        </linearGradient>

                        <linearGradient
                            :id="`${gradPrefix}${obj.id}-stroke-gradient`"
                            v-bind="getLinearGradientCoordinates(obj.gradientAngle || 45)"
                        >
                            <stop offset="0%" :stop-color="obj.stroke" />
                            <stop offset="100%" stop-color="#C084FC" />
                        </linearGradient>
                    </template>
                </defs>

                <!-- Composition Stage / Backdrop Sheet (non-world backdrop + viewport-fixed background) -->
                <g v-if="showStage" class="pointer-events-none" data-layer="stage-backdrop">
                    <rect
                        v-if="sceneBackground?.type === 'transparent'"
                        x="0"
                        y="0"
                        :width="stageWidth"
                        :height="stageHeight"
                        :fill="`url(#${checkerPatternId})`"
                    />
                    <rect
                        v-else
                        x="0"
                        y="0"
                        :width="stageWidth"
                        :height="stageHeight"
                        :fill="sceneBackground?.color || '#FFFFFF'"
                        :fill-opacity="sceneBackground?.type === 'color' ? (sceneBackground?.opacity ?? 1) : 1"
                    />
                    <g
                        v-if="sceneBackground?.type === 'image' && sceneBackground?.fixedToViewport && resolvedBgImageUrl"
                        :clip-path="`url(#${stageClipId})`"
                    >
                        <image
                            x="0"
                            y="0"
                            :width="sceneBackground.fit === 'native' && resolvedBgAsset?.width ? resolvedBgAsset.width : stageWidth"
                            :height="sceneBackground.fit === 'native' && resolvedBgAsset?.height ? resolvedBgAsset.height : stageHeight"
                            :opacity="sceneBackground.opacity ?? 1"
                            :preserveAspectRatio="backgroundFitToPreserveAspectRatio(sceneBackground.fit)"
                            :href="resolvedBgImageUrl"
                        />
                    </g>
                </g>

                <!-- Scene Viewport & Camera-Transformed Content -->
                <g
                    data-layer="scene-viewport"
                    :clip-path="showStage && cameraViewEnabled ? `url(#${stageClipId})` : undefined"
                >
                    <g :transform="activeCameraTransform">
                        <!-- World-Space Background Image (moves & zooms cleanly with camera unless fixedToViewport) -->
                        <g
                            v-if="showStage && sceneBackground?.type === 'image' && !sceneBackground?.fixedToViewport && resolvedBgImageUrl"
                            class="pointer-events-none"
                            :clip-path="!cameraViewEnabled ? `url(#${stageClipId})` : undefined"
                        >
                            <image
                                x="0"
                                y="0"
                                :width="sceneBackground.fit === 'native' && resolvedBgAsset?.width ? resolvedBgAsset.width : stageWidth"
                                :height="sceneBackground.fit === 'native' && resolvedBgAsset?.height ? resolvedBgAsset.height : stageHeight"
                                :opacity="sceneBackground.opacity ?? 1"
                                :preserveAspectRatio="backgroundFitToPreserveAspectRatio(sceneBackground.fit)"
                                :href="resolvedBgImageUrl"
                            />
                        </g>

                        <!-- Editor-Only Onion Skinning Overlay (ALWAYS clipped to Scene/Camera Viewport) -->
                        <g
                            v-if="onionSkins.length > 0"
                            data-layer="editor-onion-skin"
                            class="pointer-events-none"
                            :clip-path="onionSkinClipPath"
                        >
                            <g
                                v-for="layer in onionSkins"
                                :key="`onion-${layer.frame}`"
                                :opacity="layer.opacity"
                            >
                                    <g
                                        v-for="obj in visibleOnionObjects(layer.objects)"
                                        :key="`onion-${layer.frame}-${obj.id}`"
                                        :transform="worldSvgTransform(obj, layer.objects, hierarchicalTransforms)"
                                    >
                                        <rect
                                            v-if="obj.kind === 'rect'"
                                            :width="obj.width"
                                            :height="obj.height"
                                            :rx="obj.radius"
                                            :fill="layer.tint"
                                            fill-opacity="0.22"
                                            :stroke="layer.tint"
                                            stroke-width="1.5"
                                        />
                                        <ellipse
                                            v-else-if="obj.kind === 'ellipse'"
                                            :cx="obj.width / 2"
                                            :cy="obj.height / 2"
                                            :rx="obj.width / 2"
                                            :ry="obj.height / 2"
                                            :fill="layer.tint"
                                            fill-opacity="0.22"
                                            :stroke="layer.tint"
                                            stroke-width="1.5"
                                        />
                                        <path
                                            v-else-if="['polygon', 'star', 'line', 'curve', 'pen'].includes(obj.kind)"
                                            :d="renderObjectPathD(obj)"
                                            :fill="obj.fillMode === 'none' ? 'none' : layer.tint"
                                            fill-opacity="0.22"
                                            :stroke="layer.tint"
                                            stroke-width="1.5"
                                        />
                                        <text
                                            v-else-if="obj.kind === 'text'"
                                            :x="obj.textAlign === 'center' ? obj.width / 2 : obj.textAlign === 'right' ? obj.width : 0"
                                            :y="obj.fontSize || 18"
                                            :font-size="obj.fontSize || 18"
                                            :font-weight="obj.fontWeight || 'normal'"
                                            :text-anchor="obj.textAlign === 'center' ? 'middle' : obj.textAlign === 'right' ? 'end' : 'start'"
                                            :fill="layer.tint"
                                            fill-opacity="0.45"
                                        >
                                            {{ obj.text || 'Text' }}
                                        </text>
                                        <rect
                                            v-else-if="obj.kind === 'image' || obj.kind === 'svg'"
                                            :width="obj.width"
                                            :height="obj.height"
                                            :fill="layer.tint"
                                            fill-opacity="0.18"
                                            :stroke="layer.tint"
                                            stroke-width="1.5"
                                            stroke-dasharray="4 3"
                                        />
                                    </g>
                                </g>
                            </g>

                        <!-- Scene Content Objects -->
                        <g data-layer="scene-content">
                            <g
                                v-for="obj in visibleObjects"
                                :key="obj.id"
                                :data-object-id="obj.id"
                                :transform="worldSvgTransform(obj, objects, hierarchicalTransforms)"
                                :opacity="hierarchicalTransforms ? getWorldOpacity(obj, objects) : obj.opacity"
                                :class="(hierarchicalTransforms ? isAncestorLocked(obj, objects) : obj.locked) ? 'cursor-not-allowed' : 'cursor-pointer'"
                            >
                                <!-- Rectangle / Rounded Rectangle -->
                                <rect
                                    v-if="obj.kind === 'rect'"
                                    :width="obj.width"
                                    :height="obj.height"
                                    :rx="obj.radius"
                                    :fill="paintValue(obj, 'fill', gradPrefix)"
                                    :stroke="paintValue(obj, 'stroke', gradPrefix)"
                                    :stroke-width="obj.strokeWidth"
                                    :stroke-opacity="obj.strokeOpacity !== undefined ? obj.strokeOpacity : 1"
                                    :stroke-dasharray="obj.strokeDash"
                                    :stroke-linecap="obj.strokeLinecap || 'round'"
                                    :stroke-linejoin="obj.strokeLinejoin || 'round'"
                                />

                                <!-- Ellipse / Circle -->
                                <ellipse
                                    v-else-if="obj.kind === 'ellipse'"
                                    :cx="obj.width / 2"
                                    :cy="obj.height / 2"
                                    :rx="obj.width / 2"
                                    :ry="obj.height / 2"
                                    :fill="paintValue(obj, 'fill', gradPrefix)"
                                    :stroke="paintValue(obj, 'stroke', gradPrefix)"
                                    :stroke-width="obj.strokeWidth"
                                    :stroke-opacity="obj.strokeOpacity !== undefined ? obj.strokeOpacity : 1"
                                    :stroke-dasharray="obj.strokeDash"
                                />

                                <!-- Vector Paths: Bézier Curve, Line, Pen, Freeform, Polygon, Star -->
                                <path
                                    v-else-if="['polygon', 'star', 'line', 'curve', 'pen'].includes(obj.kind)"
                                    :d="renderObjectPathD(obj)"
                                    :fill="paintValue(obj, 'fill', gradPrefix)"
                                    :stroke="paintValue(obj, 'stroke', gradPrefix)"
                                    :stroke-width="obj.strokeWidth"
                                    :stroke-opacity="obj.strokeOpacity !== undefined ? obj.strokeOpacity : 1"
                                    :stroke-dasharray="obj.strokeDash"
                                    :stroke-linecap="obj.strokeLinecap || 'round'"
                                    :stroke-linejoin="obj.strokeLinejoin || 'round'"
                                />

                                <!-- Transparent hit area for thin strokes so clicking is easy -->
                                <path
                                    v-if="['line', 'curve', 'pen'].includes(obj.kind)"
                                    :d="renderObjectPathD(obj)"
                                    fill="none"
                                    stroke="transparent"
                                    stroke-width="16"
                                    pointer-events="stroke"
                                />

                                <!-- Editable Typography Text -->
                                <text
                                    v-else-if="obj.kind === 'text'"
                                    :x="obj.textAlign === 'center' ? obj.width / 2 : obj.textAlign === 'right' ? obj.width : 0"
                                    :y="obj.fontSize || 18"
                                    :font-size="obj.fontSize || 18"
                                    :font-weight="obj.fontWeight || 'normal'"
                                    :text-anchor="obj.textAlign === 'center' ? 'middle' : obj.textAlign === 'right' ? 'end' : 'start'"
                                    :fill="paintValue(obj, 'fill', gradPrefix)"
                                    class="select-none font-sans"
                                >
                                    {{ obj.text || 'Text' }}
                                </text>

                                <!-- Imported SVG -->
                                <image
                                    v-else-if="obj.kind === 'svg' && obj.svgData"
                                    :href="`data:image/svg+xml;charset=utf-8,${encodeURIComponent(obj.svgData)}`"
                                    :width="obj.width"
                                    :height="obj.height"
                                    preserveAspectRatio="none"
                                />

                                <!-- Imported Raster Image -->
                                <image
                                    v-else-if="obj.kind === 'image' && resolveImageHref(obj)"
                                    :href="resolveImageHref(obj)"
                                    :width="obj.width"
                                    :height="obj.height"
                                    preserveAspectRatio="none"
                                />
                            </g>
                        </g>
                    </g>
                </g>

                <!-- Stage Border Outline & Label (rendered cleanly over stage perimeter) -->
                <g v-if="showStage" class="pointer-events-none" data-layer="stage-border">
                    <rect
                        x="0"
                        y="0"
                        :width="stageWidth"
                        :height="stageHeight"
                        fill="none"
                        stroke="#CBD5E1"
                        :stroke-width="1 / zoom"
                        rx="2"
                    />
                    <text
                        x="4"
                        :y="-8 / zoom"
                        :font-size="11 / zoom"
                        fill="#94A3B8"
                        class="select-none font-mono"
                    >
                        Canvas ({{ stageWidth }} &times; {{ stageHeight }}){{ cameraViewEnabled ? ' · Camera View' : '' }}
                    </text>
                </g>

                <!-- Scene Camera Framing Overlay (in Editor view when camera is present) -->
                <g
                    v-if="showStage && camera && !cameraViewEnabled && cameraOverlayTransform"
                    :transform="cameraOverlayTransform"
                    class="pointer-events-none"
                >
                    <rect
                        x="0"
                        y="0"
                        :width="stageWidth"
                        :height="stageHeight"
                        fill="none"
                        stroke="#2377C8"
                        :stroke-width="1.5 / zoom"
                        stroke-dasharray="6 4"
                    />
                    <rect
                        x="0"
                        :y="-18 / zoom"
                        :width="44 / zoom"
                        :height="16 / zoom"
                        rx="2"
                        fill="#2377C8"
                    />
                    <text
                        :x="6 / zoom"
                        :y="-6 / zoom"
                        :font-size="10 / zoom"
                        fill="#FFFFFF"
                        class="font-mono font-semibold"
                    >
                        CAM
                    </text>
                </g>

                <!-- Selection, Anchors, Draft & Marquee Overlays (transformed with Camera so overlays always match scene content 1:1) -->
                <g data-layer="editor-overlays" :transform="activeCameraTransform">
                <!-- Selection Bounding Box & Transform Handles (Object Select Mode) -->
                <g v-if="selectionBounds && tool !== 'pointer'" class="pointer-events-auto">
                    <!-- Individual Member World Outlines when multiple objects selected -->
                    <template v-if="hierarchicalTransforms && selectedItems.length > 1">
                        <polygon
                            v-for="selObj in selectedItems"
                            :key="`sel-outline-${selObj.id}`"
                            :points="objectCornerPolygon(selObj)"
                            fill="none"
                            stroke="#59AFFF"
                            :stroke-width="1 / overlayScale"
                            stroke-dasharray="2 2"
                            pointer-events="none"
                        />
                    </template>

                    <!-- Combined Bounding Rect -->
                    <rect
                        :x="selectionBounds.x"
                        :y="selectionBounds.y"
                        :width="selectionBounds.width"
                        :height="selectionBounds.height"
                        fill="#59AFFF"
                        fill-opacity="0.04"
                        stroke="#2377C8"
                        :stroke-width="1.5 / overlayScale"
                        stroke-dasharray="4 3"
                        vector-effect="non-scaling-stroke"
                        pointer-events="none"
                    />

                    <!-- Selection is unlocked: show interactive collective or single transform handles -->
                    <template v-if="canTransformSelection">
                        <!-- Rotation Stem & Handle -->
                        <line
                            :x1="selectionBounds.x + selectionBounds.width / 2"
                            :y1="selectionBounds.y"
                            :x2="selectionBounds.x + selectionBounds.width / 2"
                            :y2="selectionBounds.y - 24 / overlayScale"
                            stroke="#2377C8"
                            :stroke-width="1.2 / overlayScale"
                            vector-effect="non-scaling-stroke"
                            pointer-events="none"
                        />
                        <circle
                            :cx="selectionBounds.x + selectionBounds.width / 2"
                            :cy="selectionBounds.y - 24 / overlayScale"
                            :r="5.5 / overlayScale"
                            fill="white"
                            stroke="#2377C8"
                            :stroke-width="1.5 / overlayScale"
                            data-handle="rotate"
                            class="cursor-grab hover:scale-125 transition-transform"
                        />

                        <!-- Customizable Pivot / Origin Crosshair Indicator (single object) -->
                        <g
                            v-if="selectedObject"
                            :transform="`translate(${getSelectedWorldPivot(selectedObject).x} ${getSelectedWorldPivot(selectedObject).y})`"
                            class="pointer-events-none"
                        >
                            <circle :r="4.5 / overlayScale" fill="none" stroke="#2377C8" :stroke-width="1.2 / overlayScale" />
                            <circle :r="2 / overlayScale" fill="#2377C8" />
                            <line :x1="-6 / overlayScale" :y1="0" :x2="6 / overlayScale" :y2="0" stroke="#2377C8" :stroke-width="1 / overlayScale" />
                            <line :x1="0" :y1="-6 / overlayScale" :x2="0" :y2="6 / overlayScale" stroke="#2377C8" :stroke-width="1 / overlayScale" />
                        </g>

                        <!-- 8 Resize Handles -->
                        <rect
                            v-for="h in resizeHandles"
                            :key="h.id"
                            :x="h.x - 4 / overlayScale"
                            :y="h.y - 4 / overlayScale"
                            :width="8 / overlayScale"
                            :height="8 / overlayScale"
                            fill="white"
                            stroke="#2377C8"
                            :stroke-width="1.5 / overlayScale"
                            :data-handle="h.id"
                            :class="h.cursor"
                        />
                    </template>
                </g>

                <!-- DIRECT SELECTION MODE (tool === 'pointer'): Editable Anchors & Bézier Handles -->
                <g
                    v-if="selectedObject && tool === 'pointer'"
                    :transform="worldSvgTransform(selectedObject, objects, hierarchicalTransforms)"
                    class="pointer-events-auto"
                >
                    <!-- Clickable path stroke to insert new anchor point with exact subdivision -->
                    <path
                        :d="renderObjectPathD(selectedObject)"
                        fill="none"
                        stroke="transparent"
                        stroke-width="16"
                        pointer-events="stroke"
                        class="cursor-copy"
                        data-action="insert-anchor"
                    />

                    <!-- Bézier Control Handles for Selected Anchors -->
                    <template v-for="anchorIdx in selectedAnchorIndices" :key="`handles-${anchorIdx}`">
                        <g v-if="activeAnchors[anchorIdx]">
                            <!-- Incoming Handle (handleIn) -->
                            <template v-if="activeAnchors[anchorIdx].handleIn">
                                <line
                                    :x1="activeAnchors[anchorIdx].x"
                                    :y1="activeAnchors[anchorIdx].y"
                                    :x2="activeAnchors[anchorIdx].x + activeAnchors[anchorIdx].handleIn!.x"
                                    :y2="activeAnchors[anchorIdx].y + activeAnchors[anchorIdx].handleIn!.y"
                                    stroke="#59AFFF"
                                    :stroke-width="1.2 / overlayScale"
                                    pointer-events="none"
                                />
                                <circle
                                    :cx="activeAnchors[anchorIdx].x + activeAnchors[anchorIdx].handleIn!.x"
                                    :cy="activeAnchors[anchorIdx].y + activeAnchors[anchorIdx].handleIn!.y"
                                    :r="4.5 / overlayScale"
                                    fill="#59AFFF"
                                    stroke="white"
                                    :stroke-width="1.2 / overlayScale"
                                    data-handle-type="in"
                                    :data-anchor-index="anchorIdx"
                                    class="cursor-pointer hover:scale-125 transition-transform"
                                />
                            </template>

                            <!-- Outgoing Handle (handleOut) -->
                            <template v-if="activeAnchors[anchorIdx].handleOut">
                                <line
                                    :x1="activeAnchors[anchorIdx].x"
                                    :y1="activeAnchors[anchorIdx].y"
                                    :x2="activeAnchors[anchorIdx].x + activeAnchors[anchorIdx].handleOut!.x"
                                    :y2="activeAnchors[anchorIdx].y + activeAnchors[anchorIdx].handleOut!.y"
                                    stroke="#59AFFF"
                                    :stroke-width="1.2 / overlayScale"
                                    pointer-events="none"
                                />
                                <circle
                                    :cx="activeAnchors[anchorIdx].x + activeAnchors[anchorIdx].handleOut!.x"
                                    :cy="activeAnchors[anchorIdx].y + activeAnchors[anchorIdx].handleOut!.y"
                                    :r="4.5 / overlayScale"
                                    fill="#59AFFF"
                                    stroke="white"
                                    :stroke-width="1.2 / overlayScale"
                                    data-handle-type="out"
                                    :data-anchor-index="anchorIdx"
                                    class="cursor-pointer hover:scale-125 transition-transform"
                                />
                            </template>
                        </g>
                    </template>

                    <!-- Anchor Markers by Type: Corner (square), Smooth (circle), Symmetric (diamond) -->
                    <g
                        v-for="(anchor, idx) in activeAnchors"
                        :key="anchor.id || `anchor-${idx}`"
                        :data-anchor-index="idx"
                        class="cursor-pointer hover:scale-125 transition-transform"
                    >
                        <!-- Corner: Square Marker -->
                        <rect
                            v-if="anchor.type === 'corner'"
                            :x="anchor.x - 4.5 / overlayScale"
                            :y="anchor.y - 4.5 / overlayScale"
                            :width="9 / overlayScale"
                            :height="9 / overlayScale"
                            :fill="selectedAnchorIndices.includes(idx) ? '#2377C8' : 'white'"
                            stroke="#2377C8"
                            :stroke-width="1.5 / overlayScale"
                        />

                        <!-- Smooth: Circle Marker -->
                        <circle
                            v-else-if="anchor.type === 'smooth'"
                            :cx="anchor.x"
                            :cy="anchor.y"
                            :r="4.5 / overlayScale"
                            :fill="selectedAnchorIndices.includes(idx) ? '#2377C8' : 'white'"
                            stroke="#2377C8"
                            :stroke-width="1.5 / overlayScale"
                        />

                        <!-- Symmetric: Diamond Marker -->
                        <polygon
                            v-else-if="anchor.type === 'symmetric'"
                            :points="diamondPoints(anchor.x, anchor.y, 11 / overlayScale)"
                            :fill="selectedAnchorIndices.includes(idx) ? '#2377C8' : 'white'"
                            stroke="#2377C8"
                            :stroke-width="1.5 / overlayScale"
                        />
                    </g>
                </g>

                <!-- In-Progress Drawing Preview -->
                <g v-if="draft" class="pointer-events-none">
                    <!-- Live Bézier / Polyline Path Preview -->
                    <path
                        v-if="draft.anchors && draft.anchors.length > 0"
                        :d="pathAnchorsToSvgPath(draft.anchors, draft.closed || false)"
                        fill="#59AFFF22"
                        stroke="#2377C8"
                        :stroke-width="2 / overlayScale"
                        stroke-dasharray="5 4"
                    />
                    <polyline
                        v-else-if="draft.points.length > 0"
                        :points="pointsToString(draft.points)"
                        fill="none"
                        stroke="#2377C8"
                        :stroke-width="2 / overlayScale"
                        stroke-dasharray="5 4"
                        stroke-linecap="round"
                    />

                    <!-- Active Pen Draft Anchor Markers -->
                    <template v-if="draft.anchors">
                        <circle
                            v-for="(a, aIdx) in draft.anchors"
                            :key="`draft-a-${aIdx}`"
                            :cx="a.x"
                            :cy="a.y"
                            :r="4 / overlayScale"
                            fill="white"
                            stroke="#2377C8"
                            :stroke-width="1.5 / overlayScale"
                        />
                    </template>
                </g>

                <!-- Marquee Selection Box (for multi-selection of objects or anchors) -->
                <rect
                    v-if="marqueeBox"
                    :x="marqueeBox.x"
                    :y="marqueeBox.y"
                    :width="marqueeBox.width"
                    :height="marqueeBox.height"
                    fill="#59AFFF"
                    fill-opacity="0.12"
                    stroke="#2377C8"
                    :stroke-width="1 / overlayScale"
                    stroke-dasharray="4 3"
                    pointer-events="none"
                />
                </g>
            </g>
        </svg>

        <!-- Empty Canvas Placeholder -->
        <div
            v-if="showEmptyPlaceholder && visibleObjects.length === 0"
            class="pointer-events-none absolute inset-0 flex items-center justify-center select-none"
        >
            <div class="rounded-card border border-border bg-surface/95 px-8 py-7 text-center shadow-panel backdrop-blur-sm max-w-sm">
                <span class="flex size-12 mx-auto items-center justify-center rounded-2xl bg-primary-light text-primary-dark mb-3">
                    <span class="material-icons text-2xl">draw</span>
                </span>
                <h3 class="text-base font-semibold text-foreground">Canvas is ready</h3>
                <p class="mt-1 text-xs text-muted leading-5">
                    Select a shape, draw with Bézier pen, or sketch with freeform tool.
                </p>
            </div>
        </div>

        <!-- Floating Bottom-Left HUD: Navigation Shortcuts -->
        <div class="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-control border border-border bg-surface/90 px-2.5 py-1.5 text-[11px] text-muted shadow-panel backdrop-blur-xs select-none">
            <span><kbd class="font-sans font-semibold text-text">Space</kbd> + drag to pan</span>
            <span class="text-border-strong">·</span>
            <span><kbd class="font-sans font-semibold text-text">V</kbd> Object</span>
            <span class="text-border-strong">·</span>
            <span><kbd class="font-sans font-semibold text-text">A</kbd> Anchors</span>
            <span class="text-border-strong">·</span>
            <span><kbd class="font-sans font-semibold text-text">P</kbd> Pen</span>
        </div>

        <!-- Floating Bottom-Right HUD: Canvas Zoom Controls -->
        <div class="absolute bottom-3 right-3 flex items-center gap-1 rounded-control border border-border bg-surface p-1 shadow-panel select-none">
            <button
                type="button"
                class="size-7 rounded text-muted hover:bg-secondary hover:text-text transition-colors"
                title="Zoom out"
                @click="emit('zoom-out')"
            >
                <span class="material-icons text-base">remove</span>
            </button>
            <button
                type="button"
                class="min-w-12 px-1 text-center text-xs font-medium text-text hover:text-primary transition-colors"
                title="Reset zoom to 100%"
                @click="emit('reset-zoom')"
            >
                {{ Math.round(zoom * 100) }}%
            </button>
            <button
                type="button"
                class="size-7 rounded text-muted hover:bg-secondary hover:text-text transition-colors"
                title="Zoom in"
                @click="emit('zoom-in')"
            >
                <span class="material-icons text-base">add</span>
            </button>
            <span class="h-4 border-l border-border" />
            <button
                type="button"
                class="size-7 rounded text-muted hover:bg-secondary hover:text-text transition-colors"
                title="Fit to center"
                @click="emit('fit-center')"
            >
                <span class="material-icons text-base">center_focus_strong</span>
            </button>
        </div>
    </div>
</template>
