<script setup lang="ts">
import { computed, ref } from 'vue'
import CompContextMenu, { type ContextMenuItem } from '@/comps/CompContextMenu.vue'
import type { DesignerObject } from '@/app/designer/types'
import type {
    CameraKeyframe,
    Interpolation,
    Keyframe,
    ObjectAnimation,
    TimelineFilterMode
} from '@/app/animator/types'
import { formatFrameTime } from '@/funcs/animation.fun'

const props = withDefaults(defineProps<{
    objects: DesignerObject[]
    animations: ObjectAnimation[]
    selectedIds: string[]
    selectedKeyframeId: string | null
    currentFrame: number
    startFrame?: number
    endFrame?: number
    totalFrames?: number
    fps?: number
    isPlaying?: boolean
    loop?: boolean
    clipName?: string
    cameraKeyframes?: CameraKeyframe[]
    selectedCameraKeyframeId?: string | null
    filterMode?: TimelineFilterMode
    hasClipboardPose?: boolean
    height?: number
    collapsed?: boolean
}>(), {
    startFrame: 0,
    endFrame: 60,
    totalFrames: 60,
    fps: 24,
    isPlaying: false,
    loop: true,
    clipName: '',
    cameraKeyframes: () => [],
    selectedCameraKeyframeId: null,
    filterMode: 'selection',
    hasClipboardPose: false,
    height: 196,
    collapsed: false
})

const emit = defineEmits<{
    'update:currentFrame': [frame: number]
    'update:filterMode': [mode: TimelineFilterMode]
    'toggle-loop': []
    'toggle-collapse': []
    play: []
    pause: []
    stop: []
    'first-frame': []
    'last-frame': []
    'prev-frame': []
    'next-frame': []
    'prev-keyframe': []
    'next-keyframe': []
    'select-object': [id: string, isShift: boolean]
    'select-keyframe': [keyframeId: string | null, objectId: string | null]
    'add-keyframe': [objectId?: string]
    'delete-keyframe': [keyframeId?: string, objectId?: string]
    'move-keyframe': [keyframeId: string, objectId: string, newFrame: number]
    'set-keyframe-interpolation': [keyframeId: string, objectId: string, mode: Interpolation]
    'move-keyframe-end': []
    'duplicate-keyframe': [keyframeId: string, objectId: string]
    'select-camera-keyframe': [keyframeId: string | null]
    'add-camera-keyframe': []
    'delete-camera-keyframe': [keyframeId?: string]
    'move-camera-keyframe': [keyframeId: string, newFrame: number]
    'set-camera-keyframe-interpolation': [keyframeId: string, mode: Interpolation]
    'copy-pose': []
    'paste-pose': []
}>()

// Context menu state for keyframes and track rows
const timelineContextMenu = ref<{
    visible: boolean
    x: number
    y: number
    kind: 'keyframe' | 'camera-keyframe' | 'track' | 'camera-track'
    objectId?: string
    keyframeId?: string
    frame: number
}>({
    visible: false,
    x: 0,
    y: 0,
    kind: 'track',
    frame: 0
})

function openTrackContextMenu(event: MouseEvent, objectId?: string) {
    const frame = getFrameFromPointerX(event.clientX)
    timelineContextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        kind: objectId ? 'track' : 'camera-track',
        objectId,
        frame
    }
}

function openKeyframeContextMenu(event: MouseEvent, kf: Keyframe, objectId: string) {
    emit('select-keyframe', kf.id, objectId)
    timelineContextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        kind: 'keyframe',
        objectId,
        keyframeId: kf.id,
        frame: kf.frame
    }
}

function openCameraKeyframeContextMenu(event: MouseEvent, kf: CameraKeyframe) {
    emit('select-camera-keyframe', kf.id)
    timelineContextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        kind: 'camera-keyframe',
        keyframeId: kf.id,
        frame: kf.frame
    }
}

const timelineContextMenuItems = computed<ContextMenuItem[]>(() => {
    const ctx = timelineContextMenu.value
    if (ctx.kind === 'keyframe' || ctx.kind === 'camera-keyframe') {
        return [
            { id: 'jump', label: `Jump to Frame ${ctx.frame}`, icon: 'my_location' },
            { id: 'div-interp', divider: true },
            { id: 'interp:linear', label: 'Interpolation: Linear', icon: 'trending_flat' },
            { id: 'interp:ease-in-out', label: 'Interpolation: Ease In-Out', icon: 'swap_calls' },
            { id: 'interp:hold', label: 'Interpolation: Hold', icon: 'pause' },
            { id: 'div-del', divider: true },
            { id: 'delete-kf', label: 'Delete Keyframe', icon: 'delete_outline', danger: true }
        ]
    }
    return [
        { id: 'jump', label: `Move Playhead to Frame ${ctx.frame}`, icon: 'schedule' },
        { id: 'add-kf-here', label: `Add Keyframe @ Frame ${ctx.frame}`, icon: 'diamond' },
        { id: 'div-pose', divider: true },
        { id: 'copy-pose', label: 'Copy Pose at Current Frame', icon: 'content_copy', disabled: props.selectedIds.length === 0 },
        { id: 'paste-pose', label: 'Paste Pose Here', icon: 'content_paste', disabled: !props.hasClipboardPose }
    ]
})

function handleTimelineContextMenuSelect(actionId: string) {
    const ctx = timelineContextMenu.value
    timelineContextMenu.value.visible = false

    if (actionId === 'jump') {
        emit('update:currentFrame', ctx.frame)
    } else if (actionId === 'add-kf-here') {
        emit('update:currentFrame', ctx.frame)
        if (ctx.kind === 'camera-track') emit('add-camera-keyframe')
        else emit('add-keyframe', ctx.objectId)
    } else if (actionId === 'copy-pose') {
        emit('copy-pose')
    } else if (actionId === 'paste-pose') {
        emit('update:currentFrame', ctx.frame)
        emit('paste-pose')
    } else if (actionId.startsWith('interp:') && ctx.keyframeId) {
        const mode = actionId.split(':')[1] as Interpolation
        if (ctx.kind === 'camera-keyframe') {
            emit('set-camera-keyframe-interpolation', ctx.keyframeId, mode)
        } else if (ctx.objectId) {
            emit('set-keyframe-interpolation', ctx.keyframeId, ctx.objectId, mode)
        }
    } else if (actionId === 'delete-kf' && ctx.keyframeId) {
        if (ctx.kind === 'camera-keyframe') emit('delete-camera-keyframe', ctx.keyframeId)
        else emit('delete-keyframe', ctx.keyframeId, ctx.objectId)
    }
}

const pixelsPerFrame = ref(10)
const timelineContainer = ref<HTMLElement | null>(null)

// Dragging keyframe state
const draggingKeyframe = ref<{
    kind: 'object' | 'camera'
    keyframeId: string
    objectId: string
    originalFrame: number
} | null>(null)

// Playhead scrubbing state
const isScrubbing = ref(false)

// Timeline tracks filtered purely visually without touching hidden track data
const displayedObjects = computed(() => {
    if (props.filterMode === 'all') {
        return props.objects
    }
    if (props.filterMode === 'single') {
        if (props.selectedIds.length === 0) return []
        return props.objects.filter(o => o.id === props.selectedIds[0])
    }
    return props.objects.filter(o => props.selectedIds.includes(o.id))
})

const showCameraTrack = computed(() =>
    props.filterMode === 'all' || props.cameraKeyframes.length > 0
)

const totalTrackRowCount = computed(() =>
    displayedObjects.value.length + (showCameraTrack.value ? 1 : 0)
)

const animationMap = computed(() => {
    const map = new Map<string, ObjectAnimation>()
    for (const a of props.animations) {
        map.set(a.objectId, a)
    }
    return map
})

// Ruler tick interval
const rulerStep = computed(() => {
    if (pixelsPerFrame.value >= 18) return 1
    if (pixelsPerFrame.value >= 10) return 5
    if (pixelsPerFrame.value >= 5) return 10
    return 20
})

const rulerMarks = computed(() => {
    const marks: number[] = []
    const step = rulerStep.value
    const max = Math.max(props.totalFrames, props.endFrame)
    for (let f = 0; f <= max; f += step) {
        marks.push(f)
    }
    return marks
})

const totalWidth = computed(() =>
    Math.max(800, (Math.max(props.totalFrames, props.endFrame) + 5) * pixelsPerFrame.value)
)

const playheadPositionPx = computed(() => props.currentFrame * pixelsPerFrame.value)

function getFrameFromPointerX(clientX: number): number {
    if (!timelineContainer.value) return 0
    const rect = timelineContainer.value.getBoundingClientRect()
    const scrollLeft = timelineContainer.value.scrollLeft
    const x = clientX - rect.left + scrollLeft
    const frame = Math.round(x / pixelsPerFrame.value)
    return Math.max(0, Math.min(props.totalFrames, frame))
}

// Playhead Scrubbing Handlers
function startPlayheadScrub(event: PointerEvent) {
    if (event.button !== 0) return
    isScrubbing.value = true
    const frame = getFrameFromPointerX(event.clientX)
    emit('update:currentFrame', frame)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onTimelinePointerMove(event: PointerEvent) {
    if (isScrubbing.value) {
        const frame = getFrameFromPointerX(event.clientX)
        emit('update:currentFrame', frame)
        return
    }

    if (draggingKeyframe.value) {
        const frame = getFrameFromPointerX(event.clientX)
        if (draggingKeyframe.value.kind === 'camera') {
            emit('move-camera-keyframe', draggingKeyframe.value.keyframeId, frame)
        } else {
            emit('move-keyframe', draggingKeyframe.value.keyframeId, draggingKeyframe.value.objectId, frame)
        }
    }
}

function onTimelinePointerUp() {
    isScrubbing.value = false
    if (draggingKeyframe.value) {
        emit('move-keyframe-end')
        draggingKeyframe.value = null
    }
}

// Keyframe Drag Handlers
function startKeyframeDrag(event: PointerEvent, keyframe: Keyframe, objectId: string) {
    event.stopPropagation()
    if (event.button !== 0) return

    emit('select-keyframe', keyframe.id, objectId)
    emit('select-object', objectId, false)

    draggingKeyframe.value = {
        kind: 'object',
        keyframeId: keyframe.id,
        objectId,
        originalFrame: keyframe.frame
    }

    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function startCameraKeyframeDrag(event: PointerEvent, keyframe: CameraKeyframe) {
    event.stopPropagation()
    if (event.button !== 0) return

    emit('select-camera-keyframe', keyframe.id)

    draggingKeyframe.value = {
        kind: 'camera',
        keyframeId: keyframe.id,
        objectId: '__camera__',
        originalFrame: keyframe.frame
    }

    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function zoomIn() {
    pixelsPerFrame.value = Math.min(40, pixelsPerFrame.value * 1.25)
}

function zoomOut() {
    pixelsPerFrame.value = Math.max(2, pixelsPerFrame.value / 1.25)
}

function resetZoom() {
    pixelsPerFrame.value = 10
}

function getObjectIcon(kind: string): string {
    switch (kind) {
        case 'group': return 'folder_open'
        case 'rect': return 'crop_square'
        case 'ellipse': return 'circle'
        case 'star': return 'star'
        case 'polygon': return 'change_history'
        case 'line': return 'horizontal_rule'
        case 'curve':
        case 'pen': return 'gesture'
        case 'text': return 'title'
        case 'svg': return 'polyline'
        case 'image': return 'image'
        default: return 'category'
    }
}
</script>

<template>
    <section
        class="flex flex-col shrink-0 border-t border-border bg-surface select-none"
        :style="{ height: collapsed ? '32px' : `${height}px` }"
    >
        <!-- Timeline Control Bar (Sleek 32px header) -->
        <header class="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border px-2 bg-surface text-xs whitespace-nowrap overflow-x-auto">
            <!-- Left: Selection Track Badge & Filter Mode -->
            <div class="flex shrink-0 items-center gap-1.5">
                <button
                    type="button"
                    class="flex items-center gap-1 font-semibold text-text hover:text-primary"
                    :title="collapsed ? 'Expand Timeline (T)' : 'Collapse Timeline (T)'"
                    @click="emit('toggle-collapse')"
                >
                    <span class="material-icons text-sm text-primary">{{ collapsed ? 'expand_less' : 'expand_more' }}</span>
                    <span class="hidden lg:inline">Timeline</span>
                </button>

                <span v-if="clipName && !collapsed" class="hidden xl:inline rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-primary-dark">
                    {{ clipName }}
                </span>

                <div class="flex rounded border border-border bg-background p-0.5 text-[10px]">
                    <button
                        type="button"
                        class="rounded px-1.5 py-0.5 transition-colors"
                        :class="filterMode === 'selection' ? 'bg-primary text-white font-semibold' : 'text-muted hover:text-text'"
                        title="Show tracks only for selected objects"
                        @click="emit('update:filterMode', 'selection')"
                    >
                        Selected
                    </button>
                    <button
                        type="button"
                        class="rounded px-1.5 py-0.5 transition-colors"
                        :class="filterMode === 'all' ? 'bg-primary text-white font-semibold' : 'text-muted hover:text-text'"
                        title="Show all tracks in active scene"
                        @click="emit('update:filterMode', 'all')"
                    >
                        All
                    </button>
                </div>

                <!-- Selection Status Indicator -->
                <span
                    class="hidden xl:inline rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors"
                    :class="displayedObjects.length > 0 ? 'bg-primary-light text-primary-dark font-semibold' : 'bg-secondary text-muted'"
                >
                    {{ displayedObjects.length === 1
                        ? `Track: ${displayedObjects[0].name}`
                        : (displayedObjects.length > 1
                            ? `${displayedObjects.length} Tracks`
                            : 'No Tracks')
                    }}
                </span>
            </div>

            <!-- Center: Transport & Keyframe Navigation -->
            <div class="flex shrink-0 items-center gap-0.5">
                <button
                    type="button"
                    class="hidden lg:flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Jump to Start (Home)"
                    @click="emit('first-frame')"
                >
                    <span class="material-icons text-sm">first_page</span>
                </button>

                <!-- Previous Keyframe Button -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-primary"
                    title="Previous Keyframe"
                    @click="emit('prev-keyframe')"
                >
                    <span class="material-icons text-sm">skip_previous</span>
                </button>

                <!-- Step Previous Frame Button -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Previous Frame (Left Arrow)"
                    @click="emit('prev-frame')"
                >
                    <span class="material-icons text-sm">chevron_left</span>
                </button>

                <!-- Play/Pause Toggle -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded-full text-white transition-transform active:scale-95"
                    :class="isPlaying ? 'bg-primary' : 'bg-primary/90 hover:bg-primary'"
                    :title="isPlaying ? 'Pause (Space)' : 'Play (Space)'"
                    @click="isPlaying ? emit('pause') : emit('play')"
                >
                    <span class="material-icons text-sm">{{ isPlaying ? 'pause' : 'play_arrow' }}</span>
                </button>

                <!-- Step Next Frame Button -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Next Frame (Right Arrow)"
                    @click="emit('next-frame')"
                >
                    <span class="material-icons text-sm">chevron_right</span>
                </button>

                <!-- Next Keyframe Button -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-primary"
                    title="Next Keyframe"
                    @click="emit('next-keyframe')"
                >
                    <span class="material-icons text-sm">skip_next</span>
                </button>

                <button
                    type="button"
                    class="hidden lg:flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Jump to End (End)"
                    @click="emit('last-frame')"
                >
                    <span class="material-icons text-sm">last_page</span>
                </button>

                <!-- Loop Toggle -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded transition-colors ml-0.5"
                    :class="loop ? 'text-primary bg-primary-light font-bold' : 'text-muted hover:bg-secondary hover:text-text'"
                    title="Loop Playback"
                    @click="emit('toggle-loop')"
                >
                    <span class="material-icons text-sm">repeat</span>
                </button>

                <span class="hidden sm:inline h-4 border-l border-border mx-1" />

                <!-- Frame Direct Input & Timecode -->
                <div class="flex items-center gap-1 bg-background px-1.5 py-0.5 rounded border border-border">
                    <span class="hidden xl:inline text-[10px] text-muted uppercase">Frame:</span>
                    <input
                        type="number"
                        :value="currentFrame"
                        min="0"
                        :max="totalFrames"
                        class="w-10 bg-transparent text-right font-mono text-[11px] font-semibold text-text outline-none"
                        @change="emit('update:currentFrame', Number(($event.target as HTMLInputElement).value))"
                    />
                    <span class="text-muted font-mono text-[11px]">/{{ totalFrames }}</span>
                </div>

                <span class="hidden xl:inline text-[11px] font-mono text-muted ml-1">
                    {{ formatFrameTime(currentFrame, fps) }}
                </span>
            </div>

            <!-- Right: Keyframe Operations & Timeline Zoom -->
            <div class="flex shrink-0 items-center gap-1">
                <!-- Copy / Paste Pose -->
                <button
                    type="button"
                    class="flex items-center gap-0.5 rounded border border-border bg-background px-1.5 py-1 text-[10px] font-medium text-text hover:bg-secondary disabled:opacity-40"
                    :disabled="selectedIds.length === 0"
                    title="Copy selected object(s) state at current frame"
                    @click="emit('copy-pose')"
                >
                    <span class="material-icons text-xs text-muted">content_copy</span>
                    <span class="hidden xl:inline">Copy Pose</span>
                </button>
                <button
                    type="button"
                    class="flex items-center gap-0.5 rounded border border-border bg-background px-1.5 py-1 text-[10px] font-medium text-text hover:bg-secondary disabled:opacity-40"
                    :disabled="!hasClipboardPose"
                    title="Paste copied pose as keyframe(s) at current frame"
                    @click="emit('paste-pose')"
                >
                    <span class="material-icons text-xs text-primary">content_paste</span>
                    <span class="hidden xl:inline">Paste Pose</span>
                </button>

                <!-- Add Keyframe for selected object(s) -->
                <button
                    type="button"
                    class="flex items-center gap-0.5 rounded bg-primary-light px-1.5 py-1 text-[11px] font-medium text-primary-dark hover:bg-primary hover:text-white transition-colors disabled:opacity-40"
                    :disabled="displayedObjects.length === 0 && selectedIds.length === 0"
                    title="Add Keyframe for selected object(s) at current frame (K)"
                    @click="emit('add-keyframe')"
                >
                    <span class="material-icons text-xs">add</span>
                    <span>Key</span>
                </button>

                <!-- Delete Selected Keyframe -->
                <button
                    type="button"
                    class="flex size-7 items-center justify-center rounded text-muted hover:bg-secondary hover:text-danger disabled:opacity-40"
                    :disabled="!selectedKeyframeId && !selectedCameraKeyframeId"
                    title="Delete Selected Keyframe (Del)"
                    @click="selectedCameraKeyframeId ? emit('delete-camera-keyframe', selectedCameraKeyframeId) : emit('delete-keyframe')"
                >
                    <span class="material-icons text-sm">delete_outline</span>
                </button>

                <span class="h-4 border-l border-border mx-1" />

                <!-- Zoom Controls -->
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Timeline Zoom Out"
                    @click="zoomOut"
                >
                    <span class="material-icons text-sm">remove</span>
                </button>
                <button
                    type="button"
                    class="text-[11px] font-mono text-muted hover:text-text px-1"
                    title="Reset Timeline Zoom"
                    @click="resetZoom"
                >
                    {{ pixelsPerFrame }}px
                </button>
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Timeline Zoom In"
                    @click="zoomIn"
                >
                    <span class="material-icons text-sm">add</span>
                </button>
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text border-l border-border ml-0.5 pl-0.5"
                    :title="collapsed ? 'Expand Timeline (T)' : 'Collapse Timeline (T)'"
                    @click="emit('toggle-collapse')"
                >
                    <span class="material-icons text-sm">{{ collapsed ? 'expand_less' : 'expand_more' }}</span>
                </button>
            </div>
        </header>

        <!-- Timeline Body: Track List (Left) + Ruler / Canvas (Right) -->
        <div v-if="!collapsed" class="flex min-h-0 flex-1 overflow-hidden">
            <!-- Left Track Headers -->
            <aside class="w-52 shrink-0 flex flex-col border-r border-border bg-surface overflow-y-auto">
                <!-- Ruler Header Spacer -->
                <div class="flex h-7 shrink-0 items-center justify-between border-b border-border bg-background px-3 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    <span>Tracks ({{ totalTrackRowCount }})</span>
                </div>

                <!-- Empty Track Header State -->
                <div
                    v-if="totalTrackRowCount === 0"
                    class="flex flex-1 flex-col items-center justify-center p-3 text-center text-muted"
                >
                    <span class="material-icons text-2xl text-border-strong mb-1">touch_app</span>
                    <p class="text-[11px] font-medium text-text">No tracks selected</p>
                    <p class="text-[10px] text-muted mt-0.5">Select objects or switch to All</p>
                </div>

                <!-- Track Rows -->
                <template v-else>
                    <!-- Scene Camera Track Header -->
                    <div
                        v-if="showCameraTrack"
                        class="flex h-8 shrink-0 items-center justify-between border-b border-border px-2 text-xs bg-primary-light/35 font-medium text-primary-dark"
                    >
                        <div class="flex items-center gap-1.5 min-w-0 pr-1">
                            <span class="material-icons text-sm text-primary shrink-0">videocam</span>
                            <span class="truncate">Scene Camera</span>
                        </div>
                        <button
                            type="button"
                            class="flex size-5 items-center justify-center rounded text-muted hover:bg-primary-light hover:text-primary shrink-0"
                            title="Add camera keyframe at current frame"
                            @click="emit('add-camera-keyframe')"
                        >
                            <span class="material-icons text-xs">add</span>
                        </button>
                    </div>

                    <div
                        v-for="obj in displayedObjects"
                        :key="obj.id"
                        class="flex h-8 shrink-0 items-center justify-between border-b border-border px-2 text-xs transition-colors cursor-pointer"
                        :class="selectedIds.includes(obj.id) ? 'bg-secondary/60 font-medium text-primary-dark' : 'text-text hover:bg-background'"
                        @click="emit('select-object', obj.id, false)"
                    >
                        <div class="flex items-center gap-1.5 min-w-0 pr-1">
                            <span class="material-icons text-sm shrink-0" :class="selectedIds.includes(obj.id) ? 'text-primary' : 'text-muted'">
                                {{ getObjectIcon(obj.kind) }}
                            </span>
                            <span class="truncate">{{ obj.name }}</span>
                        </div>

                        <!-- Track Add Keyframe Button -->
                        <button
                            type="button"
                            class="flex size-5 items-center justify-center rounded text-muted hover:bg-primary-light hover:text-primary shrink-0"
                            title="Add keyframe for this object at current frame"
                            @click.stop="emit('add-keyframe', obj.id)"
                        >
                            <span class="material-icons text-xs">add</span>
                        </button>
                    </div>
                </template>
            </aside>

            <!-- Right Scrollable Ruler and Keyframe Canvas -->
            <div
                ref="timelineContainer"
                class="min-w-0 flex-1 overflow-auto bg-background/50 relative"
                @pointermove="onTimelinePointerMove"
                @pointerup="onTimelinePointerUp"
                @pointercancel="onTimelinePointerUp"
            >
                <div class="relative min-h-full" :style="{ width: `${totalWidth}px` }">
                    <!-- Frame Ruler Header -->
                    <div
                        class="sticky top-0 z-20 flex h-7 border-b border-border bg-background cursor-pointer select-none"
                        @pointerdown="startPlayheadScrub"
                    >
                        <!-- Active Playback Range shading (startFrame to endFrame) -->
                        <div
                            class="absolute top-0 h-full bg-primary/5 border-l border-r border-primary/30 pointer-events-none"
                            :style="{
                                left: `${startFrame * pixelsPerFrame}px`,
                                width: `${(endFrame - startFrame) * pixelsPerFrame}px`
                            }"
                        />

                        <!-- Tick Marks -->
                        <div
                            v-for="frame in rulerMarks"
                            :key="'ruler-' + frame"
                            class="absolute top-0 flex h-full -translate-x-1/2 flex-col items-center pointer-events-none"
                            :style="{ left: `${frame * pixelsPerFrame}px` }"
                        >
                            <span class="text-[9px] font-mono text-muted">{{ frame }}</span>
                            <div class="mt-auto h-2 w-px bg-border-strong" />
                        </div>
                    </div>

                    <!-- Empty State in Timeline Canvas Area when no tracks shown -->
                    <div
                        v-if="totalTrackRowCount === 0"
                        class="flex h-36 flex-col items-center justify-center text-center text-muted select-none pointer-events-none"
                    >
                        <span class="material-icons text-3xl mb-1 text-border-strong">layers_clear</span>
                        <p class="font-medium text-xs text-text">Timeline Displays Active Scene Tracks</p>
                        <p class="text-[11px] text-muted mt-0.5 max-w-md">
                            Select objects on the Canvas or Object Tree, or switch filter to All to inspect every animated track in this scene.
                        </p>
                    </div>

                    <!-- Tracks Container -->
                    <div v-else class="relative">
                        <!-- Playback Active Region background band -->
                        <div
                            class="absolute top-0 bottom-0 pointer-events-none bg-primary/[0.02] border-l border-r border-primary/20"
                            :style="{
                                left: `${startFrame * pixelsPerFrame}px`,
                                width: `${(endFrame - startFrame) * pixelsPerFrame}px`,
                                height: `${totalTrackRowCount * 32}px`
                            }"
                        />

                        <!-- Grid vertical lines per tick -->
                        <div
                            v-for="frame in rulerMarks"
                            :key="'grid-' + frame"
                            class="absolute top-0 w-px bg-border/40 pointer-events-none"
                            :style="{
                                left: `${frame * pixelsPerFrame}px`,
                                height: `${totalTrackRowCount * 32}px`
                            }"
                        />

                        <!-- Camera Track Row -->
                        <div
                            v-if="showCameraTrack"
                            class="relative h-8 border-b border-border flex items-center bg-primary/[0.04] cursor-crosshair"
                            @dblclick="emit('add-camera-keyframe')"
                            @contextmenu.prevent="openTrackContextMenu($event)"
                        >
                            <template v-for="(kf, idx) in cameraKeyframes" :key="'cam-conn-' + kf.id">
                                <div
                                    v-if="idx < cameraKeyframes.length - 1"
                                    class="absolute h-1 top-1/2 -translate-y-1/2 rounded-full pointer-events-none"
                                    :class="kf.interpolation === 'hold' ? 'border-b-2 border-dotted border-muted' : 'bg-primary-dark/40'"
                                    :style="{
                                        left: `${kf.frame * pixelsPerFrame}px`,
                                        width: `${(cameraKeyframes[idx + 1].frame - kf.frame) * pixelsPerFrame}px`
                                    }"
                                />
                            </template>
                            <button
                                v-for="kf in cameraKeyframes"
                                :key="'cam-kf-' + kf.id"
                                type="button"
                                class="absolute top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 transition-transform cursor-grab active:cursor-grabbing hover:scale-125 focus:outline-none"
                                :class="selectedCameraKeyframeId === kf.id
                                    ? 'border-primary-dark bg-primary-dark shadow-sm ring-2 ring-primary-light scale-110'
                                    : 'border-primary-dark bg-white hover:bg-primary-light'"
                                :style="{ left: `${kf.frame * pixelsPerFrame}px` }"
                                :title="`Camera Frame ${kf.frame} · ${kf.interpolation.toUpperCase()}`"
                                @pointerdown="startCameraKeyframeDrag($event, kf)"
                                @click.stop="emit('select-camera-keyframe', kf.id)"
                                @contextmenu.prevent.stop="openCameraKeyframeContextMenu($event, kf)"
                            />
                        </div>

                        <!-- Row per displayed object -->
                        <div
                            v-for="obj in displayedObjects"
                            :key="'track-' + obj.id"
                            class="relative h-8 border-b border-border flex items-center transition-colors cursor-crosshair bg-primary/[0.03]"
                            @dblclick="emit('add-keyframe', obj.id)"
                            @contextmenu.prevent="openTrackContextMenu($event, obj.id)"
                        >
                            <!-- Connecting Interpolation Lines Between Adjacent Keyframes -->
                            <template v-if="animationMap.get(obj.id)?.keyframes">
                                <template
                                    v-for="(kf, idx) in animationMap.get(obj.id)!.keyframes"
                                    :key="'conn-' + kf.id"
                                >
                                    <div
                                        v-if="idx < animationMap.get(obj.id)!.keyframes.length - 1"
                                        class="absolute h-1 top-1/2 -translate-y-1/2 rounded-full pointer-events-none"
                                        :class="kf.interpolation === 'hold' ? 'border-b-2 border-dotted border-muted' : 'bg-primary/40'"
                                        :style="{
                                            left: `${kf.frame * pixelsPerFrame}px`,
                                            width: `${(animationMap.get(obj.id)!.keyframes[idx + 1].frame - kf.frame) * pixelsPerFrame}px`
                                        }"
                                    />
                                </template>

                                <!-- Keyframe Diamond Markers -->
                                <button
                                    v-for="kf in animationMap.get(obj.id)!.keyframes"
                                    :key="'kf-' + kf.id"
                                    type="button"
                                    class="absolute top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 transition-transform cursor-grab active:cursor-grabbing hover:scale-125 focus:outline-none"
                                    :class="selectedKeyframeId === kf.id
                                        ? 'border-primary-dark bg-primary shadow-sm ring-2 ring-primary-light scale-110'
                                        : 'border-primary bg-white hover:bg-primary-light'"
                                    :style="{ left: `${kf.frame * pixelsPerFrame}px` }"
                                    :title="`Frame ${kf.frame} · ${kf.interpolation.toUpperCase()}`"
                                    @pointerdown="startKeyframeDrag($event, kf, obj.id)"
                                    @click.stop="emit('select-keyframe', kf.id, obj.id)"
                                    @contextmenu.prevent.stop="openKeyframeContextMenu($event, kf, obj.id)"
                                />
                            </template>
                        </div>
                    </div>

                    <!-- Playhead Vertical Needle -->
                    <div
                        class="absolute top-0 bottom-0 z-30 pointer-events-none w-px bg-danger"
                        :style="{
                            left: `${playheadPositionPx}px`,
                            height: '100%'
                        }"
                    >
                        <!-- Top Playhead Marker Header -->
                        <div class="absolute -left-2 top-0 size-4 flex items-center justify-center">
                            <div class="size-3 rotate-45 bg-danger shadow-xs" />
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <CompContextMenu
            :visible="timelineContextMenu.visible"
            :x="timelineContextMenu.x"
            :y="timelineContextMenu.y"
            title="Timeline"
            :items="timelineContextMenuItems"
            @select="handleTimelineContextMenuSelect"
            @close="timelineContextMenu.visible = false"
        />
    </section>
</template>
