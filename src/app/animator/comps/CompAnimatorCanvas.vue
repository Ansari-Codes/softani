<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BoundingBox, DesignerObject, Point } from '@/app/designer/types'
import {
    getLinearGradientCoordinates,
    gridBackgroundStyle,
    paintValue,
    renderObjectPathD,
    svgTransform
} from '@/funcs/rendering.fun'

const props = defineProps<{
    objects: DesignerObject[]
    selectedIds: string[]
    selectedObject: DesignerObject | null
    selectionBounds: BoundingBox | null
    zoom: number
    offset: Point
}>()

const emit = defineEmits<{
    'select-object': [id: string, isShift: boolean]
    'clear-selection': []
    'update-object': [object: DesignerObject]
    'transform-end': []
    'zoom-in': []
    'zoom-out': []
    'reset-zoom': []
    'fit-center': []
    wheel: [event: WheelEvent]
    pointerdown: [event: PointerEvent]
    pointermove: [event: PointerEvent]
    pointerup: [event: PointerEvent]
}>()

const canvasRef = ref<HTMLElement | null>(null)

defineExpose({
    getCanvasElement: () => canvasRef.value
})

const worldTransform = computed(() =>
    `translate(${props.offset.x}px, ${props.offset.y}px) scale(${props.zoom})`
)

function isParentGroupHidden(obj: DesignerObject, all: DesignerObject[]): boolean {
    if (!obj.groupId) return false
    const parent = all.find(o => o.id === obj.groupId)
    return parent ? (parent.hidden || isParentGroupHidden(parent, all)) : false
}

const visibleObjects = computed(() =>
    props.objects.filter(obj => !obj.hidden && obj.kind !== 'group' && !isParentGroupHidden(obj, props.objects))
)

// Pivot calculation for the primary selected object
const pivotScreenPoint = computed(() => {
    if (!props.selectedObject) return null
    const px = props.selectedObject.pivotX !== undefined ? props.selectedObject.pivotX : 0.5
    const py = props.selectedObject.pivotY !== undefined ? props.selectedObject.pivotY : 0.5

    return {
        x: props.selectedObject.width * px,
        y: props.selectedObject.height * py
    }
})
</script>

<template>
    <div
        ref="canvasRef"
        class="relative flex-1 overflow-hidden select-none outline-none cursor-default"
        :style="gridBackgroundStyle(zoom, offset)"
        tabindex="0"
        @pointerdown="emit('pointerdown', $event)"
        @pointermove="emit('pointermove', $event)"
        @pointerup="emit('pointerup', $event)"
        @pointercancel="emit('pointerup', $event)"
        @wheel.prevent="emit('wheel', $event)"
    >
        <!-- World Transform Container -->
        <div
            class="absolute left-0 top-0 origin-top-left pointer-events-none"
            :style="{ transform: worldTransform }"
        >
            <svg
                class="overflow-visible pointer-events-auto"
                style="width: 1px; height: 1px;"
            >
                <!-- SVG Gradient Definitions -->
                <defs>
                    <template v-for="obj in visibleObjects" :key="obj.id + '-defs'">
                        <linearGradient
                            v-if="obj.fillMode === 'gradient'"
                            :id="obj.id + '-fill-gradient'"
                            :x1="getLinearGradientCoordinates(obj.gradientAngle || 45).x1"
                            :y1="getLinearGradientCoordinates(obj.gradientAngle || 45).y1"
                            :x2="getLinearGradientCoordinates(obj.gradientAngle || 45).x2"
                            :y2="getLinearGradientCoordinates(obj.gradientAngle || 45).y2"
                        >
                            <template v-if="obj.gradientStops && obj.gradientStops.length > 0">
                                <stop
                                    v-for="(st, stIdx) in obj.gradientStops"
                                    :key="stIdx"
                                    :offset="Math.round(st.offset * 100) + '%'"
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
                            v-if="obj.strokeMode === 'gradient'"
                            :id="obj.id + '-stroke-gradient'"
                            :x1="getLinearGradientCoordinates(obj.gradientAngle || 45).x1"
                            :y1="getLinearGradientCoordinates(obj.gradientAngle || 45).y1"
                            :x2="getLinearGradientCoordinates(obj.gradientAngle || 45).x2"
                            :y2="getLinearGradientCoordinates(obj.gradientAngle || 45).y2"
                        >
                            <stop offset="0%" :stop-color="obj.stroke" />
                            <stop offset="100%" stop-color="#38BDF8" />
                        </linearGradient>
                    </template>
                </defs>

                <!-- Scene Evaluated Objects -->
                <g id="anim-scene-layer">
                    <template v-for="obj in visibleObjects" :key="obj.id">
                        <g
                            :transform="svgTransform(obj)"
                            :opacity="obj.opacity"
                            class="cursor-pointer"
                            :data-object-id="obj.id"
                        >
                            <!-- Shapes using unified path renderer -->
                            <template v-if="obj.kind !== 'text' && obj.kind !== 'svg'">
                                <path
                                    :d="renderObjectPathD(obj)"
                                    :fill="paintValue(obj, 'fill')"
                                    :stroke="paintValue(obj, 'stroke')"
                                    :stroke-width="obj.strokeWidth"
                                    :stroke-opacity="obj.strokeOpacity !== undefined ? obj.strokeOpacity : 1"
                                    :stroke-dasharray="obj.strokeDash || undefined"
                                    :stroke-linecap="obj.strokeLinecap || 'round'"
                                    :stroke-linejoin="obj.strokeLinejoin || 'round'"
                                />
                            </template>

                            <!-- Text Object -->
                            <template v-else-if="obj.kind === 'text'">
                                <text
                                    x="0"
                                    :y="obj.fontSize ? obj.fontSize * 0.85 : 18"
                                    :font-size="obj.fontSize || 20"
                                    :font-family="obj.fontFamily || 'Inter, sans-serif'"
                                    :font-weight="obj.fontWeight || 'normal'"
                                    :text-anchor="obj.textAlign === 'center' ? 'middle' : obj.textAlign === 'right' ? 'end' : 'start'"
                                    :fill="paintValue(obj, 'fill')"
                                    :stroke="paintValue(obj, 'stroke')"
                                    :stroke-width="obj.strokeWidth || 0"
                                >
                                    {{ obj.text || 'Text' }}
                                </text>
                            </template>

                            <!-- Imported SVG -->
                            <template v-else-if="obj.kind === 'svg' && obj.svgData">
                                <g v-html="obj.svgData" />
                            </template>
                        </g>
                    </template>
                </g>

                <!-- Selection & Transform Overlay -->
                <g id="anim-overlay-layer">
                    <!-- Multi or Single Selection Bounding Box -->
                    <template v-if="selectionBounds && selectedIds.length > 0">
                        <rect
                            :x="selectionBounds.x"
                            :y="selectionBounds.y"
                            :width="selectionBounds.width"
                            :height="selectionBounds.height"
                            fill="none"
                            stroke="#59AFFF"
                            stroke-width="1.5"
                            stroke-dasharray="4 2"
                            pointer-events="none"
                        />

                        <!-- 8 Resize Handles -->
                        <rect
                            v-for="handle in [
                                { name: 'nw', x: selectionBounds.x, y: selectionBounds.y, cursor: 'nwse-resize' },
                                { name: 'n', x: selectionBounds.x + selectionBounds.width / 2, y: selectionBounds.y, cursor: 'ns-resize' },
                                { name: 'ne', x: selectionBounds.x + selectionBounds.width, y: selectionBounds.y, cursor: 'nesw-resize' },
                                { name: 'e', x: selectionBounds.x + selectionBounds.width, y: selectionBounds.y + selectionBounds.height / 2, cursor: 'ew-resize' },
                                { name: 'se', x: selectionBounds.x + selectionBounds.width, y: selectionBounds.y + selectionBounds.height, cursor: 'nwse-resize' },
                                { name: 's', x: selectionBounds.x + selectionBounds.width / 2, y: selectionBounds.y + selectionBounds.height, cursor: 'ns-resize' },
                                { name: 'sw', x: selectionBounds.x, y: selectionBounds.y + selectionBounds.height, cursor: 'nesw-resize' },
                                { name: 'w', x: selectionBounds.x, y: selectionBounds.y + selectionBounds.height / 2, cursor: 'ew-resize' }
                            ]"
                            :key="handle.name"
                            :x="handle.x - 4"
                            :y="handle.y - 4"
                            width="8"
                            height="8"
                            fill="#FFFFFF"
                            stroke="#59AFFF"
                            stroke-width="1.5"
                            :class="`cursor-${handle.cursor}`"
                            data-action="scale"
                            :data-handle="handle.name"
                        />

                        <!-- Rotation Handle & Stem -->
                        <line
                            :x1="selectionBounds.x + selectionBounds.width / 2"
                            :y1="selectionBounds.y"
                            :x2="selectionBounds.x + selectionBounds.width / 2"
                            :y2="selectionBounds.y - 20"
                            stroke="#59AFFF"
                            stroke-width="1"
                            pointer-events="none"
                        />
                        <circle
                            :cx="selectionBounds.x + selectionBounds.width / 2"
                            :cy="selectionBounds.y - 20"
                            r="4.5"
                            fill="#FFFFFF"
                            stroke="#59AFFF"
                            stroke-width="1.5"
                            class="cursor-grab"
                            data-action="rotate"
                        />
                    </template>

                    <!-- Pivot Origin Crosshair for Selected Object -->
                    <template v-if="selectedObject && pivotScreenPoint">
                        <g :transform="svgTransform(selectedObject)">
                            <circle
                                :cx="pivotScreenPoint.x"
                                :cy="pivotScreenPoint.y"
                                r="5"
                                fill="none"
                                stroke="#EF4444"
                                stroke-width="1.5"
                                pointer-events="none"
                            />
                            <line
                                :x1="pivotScreenPoint.x - 8"
                                :y1="pivotScreenPoint.y"
                                :x2="pivotScreenPoint.x + 8"
                                :y2="pivotScreenPoint.y"
                                stroke="#EF4444"
                                stroke-width="1"
                                pointer-events="none"
                            />
                            <line
                                :x1="pivotScreenPoint.x"
                                :y1="pivotScreenPoint.y - 8"
                                :x2="pivotScreenPoint.x"
                                :y2="pivotScreenPoint.y + 8"
                                stroke="#EF4444"
                                stroke-width="1"
                                pointer-events="none"
                            />
                        </g>
                    </template>
                </g>
            </svg>
        </div>

        <!-- Floating Zoom Controls in bottom right of canvas -->
        <div class="absolute bottom-4 right-4 z-20 flex items-center rounded-control border border-border bg-surface/90 shadow-panel backdrop-blur px-1 py-0.5 gap-0.5 text-xs text-muted">
            <button
                type="button"
                class="flex size-6 items-center justify-center rounded hover:bg-secondary hover:text-text"
                title="Zoom Out (-)"
                @click="emit('zoom-out')"
            >
                <span class="material-icons text-sm">remove</span>
            </button>
            <button
                type="button"
                class="px-1 font-mono hover:text-text"
                title="Reset Zoom (100%)"
                @click="emit('reset-zoom')"
            >
                {{ Math.round(zoom * 100) }}%
            </button>
            <button
                type="button"
                class="flex size-6 items-center justify-center rounded hover:bg-secondary hover:text-text"
                title="Zoom In (+)"
                @click="emit('zoom-in')"
            >
                <span class="material-icons text-sm">add</span>
            </button>
            <span class="h-3 border-l border-border mx-0.5" />
            <button
                type="button"
                class="flex size-6 items-center justify-center rounded hover:bg-secondary hover:text-text"
                title="Fit to Center"
                @click="emit('fit-center')"
            >
                <span class="material-icons text-sm">filter_center_focus</span>
            </button>
        </div>
    </div>
</template>
