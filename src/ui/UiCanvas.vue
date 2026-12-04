<script setup lang="ts">
import { computed, ref } from 'vue'

interface CanvasObject {
    id: string
    svg: string
    x: number
    y: number
    width: number
    height: number
}

const props = withDefaults(defineProps<{
    objects?: CanvasObject[]
    grid?: boolean
    selectable?: boolean
    draggable?: boolean
}>(), {
    objects: () => [],
    grid: true,
    selectable: true,
    draggable: true
})

const emit = defineEmits<{
    select: [id: string | null]
    update: [object: CanvasObject]
}>()

const zoom = ref(1)
const offset = ref({ x: 0, y: 0 })
const selectedId = ref<string | null>(null)

const canvas = ref<HTMLElement | null>(null)

const isPanning = ref(false)
const isDragging = ref(false)
const spacePressed = ref(false)

const startPointer = ref({ x: 0, y: 0 })
const startOffset = ref({ x: 0, y: 0 })
const dragStart = ref({ x: 0, y: 0 })
const objectStart = ref({ x: 0, y: 0 })

const MIN_ZOOM = 0.1
const MAX_ZOOM = 5

const transform = computed(() =>
    `translate(${offset.value.x} ${offset.value.y}) scale(${zoom.value})`
)

const gridSize = computed(() => {
    const size = 24 * zoom.value

    if (size < 8) return 8
    if (size > 48) return 48

    return size
})

const gridStyle = computed(() => ({
    backgroundSize: `${gridSize.value}px ${gridSize.value}px`,
    backgroundPosition: `${offset.value.x}px ${offset.value.y}px`
}))

function getPointerPosition(event: PointerEvent | WheelEvent) {
    const rect = canvas.value!.getBoundingClientRect()

    return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top
    }
}

function screenToWorld(x: number, y: number) {
    return {
        x: (x - offset.value.x) / zoom.value,
        y: (y - offset.value.y) / zoom.value
    }
}

function zoomAt(factor: number, x: number, y: number) {
    const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, zoom.value * factor)
    )

    const world = screenToWorld(x, y)

    zoom.value = nextZoom

    offset.value = {
        x: x - world.x * nextZoom,
        y: y - world.y * nextZoom
    }
}

function handleWheel(event: WheelEvent) {
    event.preventDefault()

    const pointer = getPointerPosition(event)
    const factor = event.deltaY < 0 ? 1.1 : 0.9

    zoomAt(factor, pointer.x, pointer.y)
}

function handlePointerDown(event: PointerEvent) {
    if (event.button === 1 || (event.button === 0 && spacePressed.value)) {
        event.preventDefault()

        isPanning.value = true
        startPointer.value = {
            x: event.clientX,
            y: event.clientY
        }
        startOffset.value = { ...offset.value }

        return
    }

    if (event.button !== 0) return

    const target = event.target as HTMLElement
    const objectElement = target.closest('[data-object-id]')

    if (!objectElement) {
        selectObject(null)
        return
    }

    const id = objectElement.getAttribute('data-object-id')

    if (!id) return

    if (props.selectable) {
        selectObject(id)
    }

    if (!props.draggable) return

    const object = props.objects.find(item => item.id === id)

    if (!object) return

    const pointer = getPointerPosition(event)

    isDragging.value = true
    dragStart.value = screenToWorld(pointer.x, pointer.y)
    objectStart.value = {
        x: object.x,
        y: object.y
    }

    canvas.value?.setPointerCapture(event.pointerId)
}

function handlePointerMove(event: PointerEvent) {
    if (isPanning.value) {
        offset.value = {
            x: startOffset.value.x + event.clientX - startPointer.value.x,
            y: startOffset.value.y + event.clientY - startPointer.value.y
        }

        return
    }

    if (!isDragging.value || !selectedId.value) return

    const object = props.objects.find(
        item => item.id === selectedId.value
    )

    if (!object) return

    const pointer = getPointerPosition(event)
    const world = screenToWorld(pointer.x, pointer.y)

    const updated = {
        ...object,
        x: objectStart.value.x + world.x - dragStart.value.x,
        y: objectStart.value.y + world.y - dragStart.value.y
    }

    emit('update', updated)
}

function handlePointerUp() {
    isPanning.value = false
    isDragging.value = false
}

function selectObject(id: string | null) {
    selectedId.value = id
    emit('select', id)
}

function zoomIn() {
    const rect = canvas.value?.getBoundingClientRect()
    if (!rect) return

    zoomAt(1.2, rect.width / 2, rect.height / 2)
}

function zoomOut() {
    const rect = canvas.value?.getBoundingClientRect()
    if (!rect) return

    zoomAt(1 / 1.2, rect.width / 2, rect.height / 2)
}

function resetView() {
    zoom.value = 1
    offset.value = { x: 0, y: 0 }
}

function centerView() {
    const rect = canvas.value?.getBoundingClientRect()
    if (!rect) return

    offset.value = {
        x: rect.width / 2,
        y: rect.height / 2
    }
}

function handleKeyDown(event: KeyboardEvent) {
    if (event.code === 'Space') {
        spacePressed.value = true
    }
}

function handleKeyUp(event: KeyboardEvent) {
    if (event.code === 'Space') {
        spacePressed.value = false
    }
}

defineExpose({
    zoomIn,
    zoomOut,
    resetView,
    centerView,
    zoom,
    selectedId
})
</script>

<template>
    <div
        ref="canvas"
        class="relative h-full w-full overflow-hidden bg-canvas select-none"
        :class="isPanning ? 'cursor-grabbing' : spacePressed ? 'cursor-grab' : 'cursor-default'"
        tabindex="0"
        @wheel="handleWheel"
        @pointerdown="handlePointerDown"
        @pointermove="handlePointerMove"
        @pointerup="handlePointerUp"
        @pointercancel="handlePointerUp"
        @keydown="handleKeyDown"
        @keyup="handleKeyUp"
        @contextmenu.prevent
    >
        <!-- Grid -->
        <div
            v-if="grid"
            class="pointer-events-none absolute inset-0"
            :style="{
                backgroundImage: 'radial-gradient(circle, #b8c9d9 1px, transparent 1px)',
                ...gridStyle
            }"
        />

        <!-- SVG World -->
        <svg
            class="absolute inset-0 size-full overflow-visible"
            xmlns="http://www.w3.org/2000/svg"
        >
            <g :transform="transform">
                <g
                    v-for="object in objects"
                    :key="object.id"
                    :data-object-id="object.id"
                    :transform="`translate(${object.x} ${object.y})`"
                    :class="{
                        'cursor-move': draggable,
                        'pointer-events-auto': true
                    }"
                >
                    <foreignObject
                        :width="object.width"
                        :height="object.height"
                        overflow="visible"
                    >
                        <div
                            xmlns="http://www.w3.org/1999/xhtml"
                            class="size-full"
                            v-html="object.svg"
                        />
                    </foreignObject>

                    <rect
                        v-if="selectedId === object.id"
                        :width="object.width"
                        :height="object.height"
                        fill="none"
                        stroke="#3798F5"
                        stroke-width="1.5"
                        vector-effect="non-scaling-stroke"
                        pointer-events="none"
                    />
                </g>
            </g>
        </svg>

        <!-- Overlay -->
        <div class="absolute bottom-4 right-4 flex items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-panel">
            <button
                type="button"
                class="size-8 rounded-md text-muted hover:bg-secondary"
                @click="zoomOut"
            >
                <span class="material-icons text-lg">remove</span>
            </button>

            <button
                type="button"
                class="min-w-14 px-2 text-xs font-medium text-text"
                @click="resetView"
            >
                {{ Math.round(zoom * 100) }}%
            </button>

            <button
                type="button"
                class="size-8 rounded-md text-muted hover:bg-secondary"
                @click="zoomIn"
            >
                <span class="material-icons text-lg">add</span>
            </button>

            <div class="mx-1 h-5 border-l border-border" />

            <button
                type="button"
                class="size-8 rounded-md text-muted hover:bg-secondary"
                title="Center view"
                @click="centerView"
            >
                <span class="material-icons text-lg">center_focus_strong</span>
            </button>
        </div>

        <!-- Empty state -->
        <div
            v-if="objects.length === 0"
            class="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
            <div class="text-center">
                <span class="material-icons text-4xl text-muted">
                    image
                </span>
                <p class="mt-2 text-sm font-medium text-text">
                    Empty Canvas
                </p>
                <p class="mt-1 text-xs text-muted">
                    Add an SVG object to get started.
                </p>
            </div>
        </div>

        <slot />
    </div>
</template>
