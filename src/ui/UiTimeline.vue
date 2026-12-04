<script setup lang="ts">
import { computed, ref } from 'vue'

export interface TimelineKeyframe {
    id: string
    frame: number
    value?: unknown
    easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'
}

export interface TimelineTrack {
    id: string
    name: string
    property: string
    keyframes: TimelineKeyframe[]
}

const props = withDefaults(defineProps<{
    tracks?: TimelineTrack[]
    currentFrame?: number
    totalFrames?: number
    fps?: number
}>(), {
    tracks: () => [],
    currentFrame: 0,
    totalFrames: 240,
    fps: 24
})

const emit = defineEmits<{
    'update:tracks': [tracks: TimelineTrack[]]
    'update:currentFrame': [frame: number]
    'keyframe-select': [keyframe: TimelineKeyframe | null, track: TimelineTrack | null]
    'keyframe-add': [keyframe: TimelineKeyframe, trackId: string]
    'keyframe-delete': [keyframeId: string, trackId: string]
}>()

const pixelsPerFrame = ref(8)
const selectedKeyframeId = ref<string | null>(null)
const selectedTrackId = ref<string | null>(null)

const timeline = ref<HTMLElement | null>(null)

const dragging = ref(false)
const dragKeyframe = ref<{
    keyframeId: string
    trackId: string
} | null>(null)

const rulerStep = computed(() => {
    if (pixelsPerFrame.value >= 12) return 5
    if (pixelsPerFrame.value >= 6) return 10
    if (pixelsPerFrame.value >= 3) return 20
    return 50
})

const timelineWidth = computed(() =>
    Math.max(800, props.totalFrames * pixelsPerFrame.value)
)

const rulerMarks = computed(() => {
    const marks = []

    for (let frame = 0; frame <= props.totalFrames; frame += rulerStep.value) {
        marks.push(frame)
    }

    return marks
})

const selectedTrack = computed(() =>
    props.tracks.find(track => track.id === selectedTrackId.value) ?? null
)

const selectedKeyframe = computed(() =>
    selectedTrack.value?.keyframes.find(
        keyframe => keyframe.id === selectedKeyframeId.value
    ) ?? null
)

const playheadStyle = computed(() => ({
    left: `${props.currentFrame * pixelsPerFrame.value}px`
}))

function getFrameFromPointer(event: MouseEvent | PointerEvent) {
    const rect = timeline.value!.getBoundingClientRect()

    const frame = Math.round(
        (event.clientX - rect.left + timeline.value!.scrollLeft) /
        pixelsPerFrame.value
    )

    return Math.max(0, Math.min(props.totalFrames, frame))
}

function setCurrentFrame(event: MouseEvent) {
    emit('update:currentFrame', getFrameFromPointer(event))
}

function selectKeyframe(keyframe: TimelineKeyframe, track: TimelineTrack) {
    selectedKeyframeId.value = keyframe.id
    selectedTrackId.value = track.id

    emit('keyframe-select', keyframe, track)
}

function addKeyframe(track: TimelineTrack) {
    const existing = track.keyframes.find(
        keyframe => keyframe.frame === props.currentFrame
    )

    if (existing) {
        selectKeyframe(existing, track)
        return
    }

    const keyframe: TimelineKeyframe = {
        id: crypto.randomUUID(),
        frame: props.currentFrame,
        value: null,
        easing: 'linear'
    }

    const updatedTracks = props.tracks.map(item =>
        item.id === track.id
            ? {
                ...item,
                keyframes: [...item.keyframes, keyframe].sort(
                    (a, b) => a.frame - b.frame
                )
            }
            : item
    )

    emit('update:tracks', updatedTracks)
    emit('keyframe-add', keyframe, track.id)

    selectKeyframe(keyframe, track)
}

function updateKeyframe(
    trackId: string,
    keyframeId: string,
    changes: Partial<TimelineKeyframe>
) {
    const updatedTracks = props.tracks.map(track => {
        if (track.id !== trackId) return track

        return {
            ...track,
            keyframes: track.keyframes
                .map(keyframe =>
                    keyframe.id === keyframeId
                        ? { ...keyframe, ...changes }
                        : keyframe
                )
                .sort((a, b) => a.frame - b.frame)
        }
    })

    emit('update:tracks', updatedTracks)
}

function deleteKeyframe() {
    if (!selectedKeyframeId.value || !selectedTrackId.value) return

    const keyframeId = selectedKeyframeId.value
    const trackId = selectedTrackId.value

    const updatedTracks = props.tracks.map(track =>
        track.id === trackId
            ? {
                ...track,
                keyframes: track.keyframes.filter(
                    keyframe => keyframe.id !== keyframeId
                )
            }
            : track
    )

    emit('update:tracks', updatedTracks)
    emit('keyframe-delete', keyframeId, trackId)

    selectedKeyframeId.value = null
    selectedTrackId.value = null

    emit('keyframe-select', null, null)
}

function startDrag(
    event: PointerEvent,
    keyframe: TimelineKeyframe,
    track: TimelineTrack
) {
    event.preventDefault()
    event.stopPropagation()

    selectKeyframe(keyframe, track)

    dragging.value = true
    dragKeyframe.value = {
        keyframeId: keyframe.id,
        trackId: track.id
    }

    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveKeyframe(event: PointerEvent) {
    if (!dragging.value || !dragKeyframe.value) return

    const frame = getFrameFromPointer(event)

    updateKeyframe(
        dragKeyframe.value.trackId,
        dragKeyframe.value.keyframeId,
        { frame }
    )
}

function stopDrag() {
    dragging.value = false
    dragKeyframe.value = null
}

function zoomIn() {
    pixelsPerFrame.value = Math.min(32, pixelsPerFrame.value * 1.25)
}

function zoomOut() {
    pixelsPerFrame.value = Math.max(1, pixelsPerFrame.value / 1.25)
}

function formatTime(frame: number) {
    const seconds = frame / props.fps
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.floor(seconds % 60)

    return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
}
</script>

<template>
    <section class="flex h-full min-h-0 flex-col border-t border-border bg-surface">

        <!-- Toolbar -->
        <header class="flex h-11 shrink-0 items-center justify-between border-b border-border px-3">
            <div class="flex items-center gap-2">
                <span class="material-icons text-lg text-muted">timeline</span>

                <span class="text-xs font-semibold text-foreground">
                    Timeline
                </span>

                <span class="text-xs text-muted">
                    {{ totalFrames }} Frames · {{ fps }} FPS
                </span>
            </div>

            <div class="flex items-center gap-1">
                <button
                    class="flex size-7 items-center justify-center rounded text-muted hover:bg-secondary disabled:opacity-40"
                    :disabled="!selectedKeyframe"
                    title="Delete keyframe"
                    @click="deleteKeyframe"
                >
                    <span class="material-icons text-lg">delete_outline</span>
                </button>

                <div class="mx-1 h-5 border-l border-border" />

                <button
                    class="flex size-7 items-center justify-center rounded text-muted hover:bg-secondary"
                    title="Zoom out"
                    @click="zoomOut"
                >
                    <span class="material-icons text-lg">remove</span>
                </button>

                <span class="min-w-12 text-center text-xs text-muted">
                    {{ Math.round(pixelsPerFrame * 100) / 100 }} px
                </span>

                <button
                    class="flex size-7 items-center justify-center rounded text-muted hover:bg-secondary"
                    title="Zoom in"
                    @click="zoomIn"
                >
                    <span class="material-icons text-lg">add</span>
                </button>
            </div>
        </header>

        <!-- Timeline content -->
        <div class="flex min-h-0 flex-1 overflow-hidden">

            <!-- Track names -->
            <aside class="z-10 w-40 shrink-0 overflow-hidden border-r border-border bg-surface">
                <div class="flex h-8 items-center border-b border-border bg-background px-3">
                    <span class="text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Properties
                    </span>
                </div>

                <div
                    v-for="track in tracks"
                    :key="track.id"
                    class="flex h-11 items-center justify-between border-b border-border px-3"
                    :class="selectedTrackId === track.id ? 'bg-secondary' : ''"
                >
                    <div class="min-w-0">
                        <p class="truncate text-xs font-medium text-text">
                            {{ track.name }}
                        </p>
                        <p class="truncate text-[10px] text-muted">
                            {{ track.property }}
                        </p>
                    </div>

                    <button
                        class="flex size-6 shrink-0 items-center justify-center rounded text-muted hover:bg-primary-light hover:text-primary"
                        title="Add keyframe at current frame"
                        @click="addKeyframe(track)"
                    >
                        <span class="material-icons text-base">add</span>
                    </button>
                </div>
            </aside>

            <!-- Scrollable ruler and tracks -->
            <div
                ref="timeline"
                class="min-w-0 flex-1 overflow-auto"
                @pointermove="moveKeyframe"
                @pointerup="stopDrag"
                @pointercancel="stopDrag"
            >
                <div
                    class="relative min-h-full"
                    :style="{ width: `${timelineWidth}px` }"
                >
                    <!-- Ruler -->
                    <div
                        class="sticky top-0 z-20 h-8 border-b border-border bg-background"
                        @click="setCurrentFrame"
                    >
                        <div
                            v-for="frame in rulerMarks"
                            :key="frame"
                            class="absolute top-0 flex h-full -translate-x-1/2 flex-col items-center"
                            :style="{ left: `${frame * pixelsPerFrame}px` }"
                        >
                            <span class="text-[10px] text-muted">
                                {{ frame }}
                            </span>

                            <div class="h-2 w-px bg-border-strong" />
                        </div>
                    </div>

                    <!-- Tracks -->
                    <div
                        v-for="track in tracks"
                        :key="track.id"
                        class="relative h-11 border-b border-border"
                        :class="selectedTrackId === track.id ? 'bg-primary/5' : ''"
                        @dblclick="addKeyframe(track)"
                    >
                        <!-- Keyframes -->
                        <button
                            v-for="keyframe in track.keyframes"
                            :key="keyframe.id"
                            type="button"
                            class="absolute top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 transition-colors"
                            :class="selectedKeyframeId === keyframe.id
                                ? 'border-primary bg-primary shadow-sm'
                                : 'border-primary bg-white hover:bg-primary-light'"
                            :style="{
                                left: `${keyframe.frame * pixelsPerFrame}px`
                            }"
                            :title="`Frame ${keyframe.frame}`"
                            @pointerdown="startDrag($event, keyframe, track)"
                            @click.stop="selectKeyframe(keyframe, track)"
                        />
                    </div>

                    <!-- Playhead -->
                    <div
                        class="pointer-events-none absolute top-0 z-30 h-full w-px bg-danger"
                        :style="playheadStyle"
                    >
                        <div class="absolute -left-1.5 top-0 size-3 rounded-sm bg-danger" />
                    </div>
                </div>
            </div>
        </div>

        <!-- Footer -->
        <footer class="flex h-8 shrink-0 items-center justify-between border-t border-border px-3">
            <span class="text-xs text-muted">
                {{ formatTime(currentFrame) }}
            </span>

            <span class="text-xs text-muted">
                <template v-if="selectedKeyframe">
                    Keyframe · Frame {{ selectedKeyframe.frame }}
                </template>
                <template v-else>
                    Frame {{ currentFrame }}
                </template>
            </span>
        </footer>
    </section>
</template>