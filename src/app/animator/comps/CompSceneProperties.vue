<script setup lang="ts">
import { computed, ref } from 'vue'
import type {
    AnimationClip,
    CameraKeyframe,
    Interpolation,
    ProjectAsset,
    SceneBackgroundFit,
    SceneBackgroundType,
    SceneCameraState
} from '@/app/animator/types'
import {
    CANVAS_DIMENSION_PRESETS,
    computeClipDurationSeconds,
    countOutOfRangeKeyframes,
    getMaxKeyframeFrame
} from '@/funcs/scene.fun'
import UiColorPicker from '@/ui/UiColorPicker.vue'
import UiSelect from '@/ui/UiSelect.vue'

const props = defineProps<{
    clip: AnimationClip
    assets: Record<string, ProjectAsset>
    currentFrame: number
    evaluatedCamera: SceneCameraState
    hasCameraKeyframeAtCurrentFrame: boolean
    activeCameraKeyframe: CameraKeyframe | null
}>()

const emit = defineEmits<{
    'rename-clip': [name: string]
    'update-dimensions': [width: number, height: number]
    'update-background': [patch: Partial<AnimationClip['scene']['background']>]
    'upload-background-image': []
    'clear-background-image': []
    'update-scene-timing': [patch: { fps?: number; startFrame?: number; endFrame?: number; loop?: boolean }]
    'extend-range-to-keyframes': []
    'update-camera': [patch: Partial<SceneCameraState>]
    'reset-camera': []
    'add-camera-keyframe': []
    'delete-camera-keyframe': []
    'update-camera-interpolation': [mode: Interpolation]
    'upload-audio': []
    'update-audio': [patch: { volume?: number; muted?: boolean; startOffsetSec?: number }]
    'remove-audio': []
}>()

const presetOptions = [
    ...CANVAS_DIMENSION_PRESETS.map(p => ({ label: p.label, value: p.id })),
    { label: 'Custom Dimensions', value: 'custom' }
]

const selectedPreset = computed(() => {
    const match = CANVAS_DIMENSION_PRESETS.find(
        p => p.width === props.clip.scene.width && p.height === props.clip.scene.height
    )
    return match ? match.id : 'custom'
})

function handlePresetSelect(presetId: string | number | null) {
    const preset = CANVAS_DIMENSION_PRESETS.find(p => p.id === presetId)
    if (preset) {
        emit('update-dimensions', preset.width, preset.height)
    }
}

const fitOptions = [
    { label: 'Cover (Fill)', value: 'cover' },
    { label: 'Contain (Fit)', value: 'contain' },
    { label: 'Stretch', value: 'stretch' },
    { label: 'Native Size', value: 'native' }
]

const bgImageAsset = computed(() => {
    const assetId = props.clip.scene.background.imageAssetId
    return assetId ? props.assets[assetId] ?? null : null
})

const hasBgImage = computed(() =>
    Boolean(props.clip.scene.background.imageDataUrl || bgImageAsset.value?.dataUrl)
)

const outOfRangeCount = computed(() => countOutOfRangeKeyframes(props.clip.scene))
const maxKfFrame = computed(() => getMaxKeyframeFrame(props.clip.scene))
const durationSec = computed(() => Math.round(computeClipDurationSeconds(props.clip) * 100) / 100)

const interpolationModes: { id: Interpolation; label: string }[] = [
    { id: 'linear', label: 'Linear' },
    { id: 'ease-in', label: 'Ease In' },
    { id: 'ease-out', label: 'Ease Out' },
    { id: 'ease-in-out', label: 'Ease In-Out' },
    { id: 'hold', label: 'Hold' }
]

function setBackgroundType(type: SceneBackgroundType) {
    emit('update-background', { type })
}

const openSections = ref({
    scene: true,
    dimensions: true,
    background: false,
    timing: true,
    camera: false,
    audio: false
})

function toggleSection(key: keyof typeof openSections.value) {
    openSections.value[key] = !openSections.value[key]
}
</script>

<template>
    <div class="divide-y divide-border text-xs">
        <!-- Scene Header Info -->
        <section class="p-2.5 space-y-2 bg-background/40">
            <button
                type="button"
                class="flex w-full items-center justify-between text-left"
                @click="toggleSection('scene')"
            >
                <span class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    <span class="material-icons text-xs">{{ openSections.scene ? 'expand_more' : 'chevron_right' }}</span>
                    <span>Active Scene</span>
                </span>
                <span class="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary-dark">
                    {{ clip.scene.width }}×{{ clip.scene.height }}
                </span>
            </button>

            <div v-show="openSections.scene">
                <label class="text-[10px] text-muted">Scene / Clip Name</label>
                <input
                    type="text"
                    :value="clip.name"
                    class="mt-0.5 w-full rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-text outline-none focus:border-primary"
                    @change="emit('rename-clip', ($event.target as HTMLInputElement).value)"
                />
            </div>
        </section>

        <!-- Canvas Dimensions -->
        <section class="p-2.5 space-y-2">
            <button
                type="button"
                class="flex w-full items-center justify-between text-left"
                @click="toggleSection('dimensions')"
            >
                <span class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    <span class="material-icons text-xs">{{ openSections.dimensions ? 'expand_more' : 'chevron_right' }}</span>
                    <span>Canvas Dimensions</span>
                </span>
                <span class="font-mono text-[10px] text-muted">{{ clip.scene.width }}×{{ clip.scene.height }}</span>
            </button>

            <div v-show="openSections.dimensions" class="space-y-2">
                <UiSelect
                    :model-value="selectedPreset"
                    :options="presetOptions"
                    mini
                    @update:model-value="handlePresetSelect"
                />

                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <label class="text-[10px] text-muted">Width (px)</label>
                        <input
                            type="number"
                            min="100"
                            max="4096"
                            :value="clip.scene.width"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-dimensions', Math.max(100, Number(($event.target as HTMLInputElement).value) || 800), clip.scene.height)"
                        />
                    </div>
                    <div>
                        <label class="text-[10px] text-muted">Height (px)</label>
                        <input
                            type="number"
                            min="100"
                            max="4096"
                            :value="clip.scene.height"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-dimensions', clip.scene.width, Math.max(100, Number(($event.target as HTMLInputElement).value) || 600))"
                        />
                    </div>
                </div>
            </div>
        </section>

        <!-- Background -->
        <section class="p-2.5 space-y-2">
            <div class="flex items-center justify-between">
                <button
                    type="button"
                    class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted"
                    @click="toggleSection('background')"
                >
                    <span class="material-icons text-xs">{{ openSections.background ? 'expand_more' : 'chevron_right' }}</span>
                    <span>Background</span>
                </button>
                <div class="flex rounded border border-border bg-background p-0.5 text-[10px]">
                    <button
                        v-for="mode in (['color', 'image', 'transparent'] as SceneBackgroundType[])"
                        :key="mode"
                        type="button"
                        class="rounded px-1.5 py-0.5 capitalize transition-colors"
                        :class="clip.scene.background.type === mode ? 'bg-primary text-white font-medium' : 'text-muted hover:text-text'"
                        @click="setBackgroundType(mode); openSections.background = true"
                    >
                        {{ mode === 'transparent' ? 'None' : mode }}
                    </button>
                </div>
            </div>

            <div v-show="openSections.background">

            <!-- Color Mode -->
            <div v-if="clip.scene.background.type === 'color'" class="space-y-2">
                <UiColorPicker
                    :model-value="clip.scene.background.color || '#FFFFFF'"
                    mini
                    @update:model-value="emit('update-background', { color: $event })"
                />
                <div>
                    <div class="flex justify-between text-[10px] text-muted mb-0.5">
                        <span>Background Opacity</span>
                        <span class="font-mono">{{ Math.round((clip.scene.background.opacity ?? 1) * 100) }}%</span>
                    </div>
                    <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        :value="clip.scene.background.opacity ?? 1"
                        class="w-full accent-primary"
                        @input="emit('update-background', { opacity: Number(($event.target as HTMLInputElement).value) })"
                    />
                </div>
            </div>

            <!-- Image Mode -->
            <div v-else-if="clip.scene.background.type === 'image'" class="space-y-2">
                <div class="flex items-center gap-1.5">
                    <button
                        type="button"
                        class="flex flex-1 items-center justify-center gap-1 rounded-control border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium text-text hover:border-primary hover:bg-secondary"
                        @click="emit('upload-background-image')"
                    >
                        <span class="material-icons text-sm text-primary">add_photo_alternate</span>
                        <span>{{ hasBgImage ? 'Replace Image' : 'Import Image' }}</span>
                    </button>
                    <button
                        v-if="hasBgImage"
                        type="button"
                        class="flex size-7 items-center justify-center rounded-control border border-border text-muted hover:border-danger hover:text-danger"
                        title="Remove background image"
                        @click="emit('clear-background-image')"
                    >
                        <span class="material-icons text-sm">delete_outline</span>
                    </button>
                </div>

                <div
                    v-if="bgImageAsset"
                    class="flex items-center justify-between rounded bg-secondary px-2 py-1 text-[10px] text-primary-dark"
                >
                    <span class="truncate font-medium">{{ bgImageAsset.name }}</span>
                    <span v-if="bgImageAsset.width" class="font-mono shrink-0 ml-1">
                        {{ bgImageAsset.width }}×{{ bgImageAsset.height }}
                    </span>
                </div>

                <div>
                    <label class="text-[10px] text-muted block mb-1">Fit Mode</label>
                    <UiSelect
                        :model-value="clip.scene.background.fit"
                        :options="fitOptions"
                        mini
                        @update:model-value="emit('update-background', { fit: $event as SceneBackgroundFit })"
                    />
                </div>

                <div>
                    <div class="flex justify-between text-[10px] text-muted mb-0.5">
                        <span>Image Opacity</span>
                        <span class="font-mono">{{ Math.round((clip.scene.background.opacity ?? 1) * 100) }}%</span>
                    </div>
                    <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        :value="clip.scene.background.opacity ?? 1"
                        class="w-full accent-primary"
                        @input="emit('update-background', { opacity: Number(($event.target as HTMLInputElement).value) })"
                    />
                </div>

                <label class="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
                    <span class="text-[11px] text-text" title="When unchecked (default), background moves and scales with Scene Camera">
                        Lock background to viewport
                    </span>
                    <input
                        type="checkbox"
                        :checked="Boolean(clip.scene.background.fixedToViewport)"
                        class="size-3.5 accent-primary"
                        @change="emit('update-background', { fixedToViewport: ($event.target as HTMLInputElement).checked })"
                    />
                </label>
            </div>

            <!-- Transparent Mode -->
            <p v-else class="rounded bg-secondary/60 px-2.5 py-2 text-[11px] text-muted">
                Scene renders with a transparent alpha background for compositing or PNG sequences.
            </p>
            </div>
        </section>

        <!-- Scene Timing & FPS -->
        <section class="p-2.5 space-y-2">
            <button
                type="button"
                class="flex w-full items-center justify-between text-left"
                @click="toggleSection('timing')"
            >
                <span class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    <span class="material-icons text-xs">{{ openSections.timing ? 'expand_more' : 'chevron_right' }}</span>
                    <span>Timing & Frame Rate</span>
                </span>
                <span class="font-mono text-[10px] text-primary-dark font-semibold">
                    {{ clip.durationFrames }}f · {{ durationSec }}s
                </span>
            </button>

            <div v-show="openSections.timing" class="space-y-2">

            <div class="grid grid-cols-4 gap-1">
                <button
                    v-for="fpsVal in [12, 24, 30, 60]"
                    :key="fpsVal"
                    type="button"
                    class="rounded border py-1 text-[10px] font-medium transition-colors"
                    :class="clip.fps === fpsVal
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-background text-text hover:bg-secondary'"
                    @click="emit('update-scene-timing', { fps: fpsVal })"
                >
                    {{ fpsVal }} fps
                </button>
            </div>

            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="text-[10px] text-muted">Start Frame</label>
                    <input
                        type="number"
                        min="0"
                        :value="clip.scene.animation.startFrame"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                        @change="emit('update-scene-timing', { startFrame: Math.max(0, Number(($event.target as HTMLInputElement).value) || 0) })"
                    />
                </div>
                <div>
                    <label class="text-[10px] text-muted">End Frame</label>
                    <input
                        type="number"
                        min="1"
                        :value="clip.scene.animation.endFrame"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                        @change="emit('update-scene-timing', { endFrame: Math.max(1, Number(($event.target as HTMLInputElement).value) || 1) })"
                    />
                </div>
            </div>

            <label class="flex items-center justify-between cursor-pointer pt-0.5">
                <span class="text-xs text-text">Loop Clip Playback</span>
                <input
                    type="checkbox"
                    :checked="clip.scene.animation.loop"
                    class="size-4 accent-primary"
                    @change="emit('update-scene-timing', { loop: ($event.target as HTMLInputElement).checked })"
                />
            </label>

            <div
                v-if="outOfRangeCount > 0"
                class="rounded-control border border-warning/40 bg-warning/10 p-2 text-[10px] text-text space-y-1"
            >
                <p>
                    <strong>{{ outOfRangeCount }}</strong> keyframe(s) exist outside the active frame range (up to frame {{ maxKfFrame }}). They are safely preserved.
                </p>
                <button
                    type="button"
                    class="font-semibold text-primary-dark underline"
                    @click="emit('extend-range-to-keyframes')"
                >
                    Extend end frame to {{ maxKfFrame }}
                </button>
            </div>
            </div>
        </section>

        <!-- Scene Camera -->
        <section class="p-2.5 space-y-2">
            <div class="flex items-center justify-between">
                <button
                    type="button"
                    class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted"
                    @click="toggleSection('camera')"
                >
                    <span class="material-icons text-xs">{{ openSections.camera ? 'expand_more' : 'chevron_right' }}</span>
                    <span>Scene Camera</span>
                </button>
                <button
                    type="button"
                    class="text-[10px] font-medium text-muted hover:text-primary"
                    @click="emit('reset-camera')"
                >
                    Reset
                </button>
            </div>

            <div v-show="openSections.camera" class="space-y-2">

            <div class="flex items-center gap-1.5">
                <button
                    type="button"
                    class="flex flex-1 items-center justify-center gap-1 rounded py-1.5 text-[11px] font-semibold transition-colors"
                    :class="hasCameraKeyframeAtCurrentFrame
                        ? 'bg-secondary text-primary-dark hover:bg-primary-light'
                        : 'bg-primary text-white hover:bg-primary-dark'"
                    @click="emit('add-camera-keyframe')"
                >
                    <span class="material-icons text-sm">{{ hasCameraKeyframeAtCurrentFrame ? 'check_circle' : 'videocam' }}</span>
                    <span>{{ hasCameraKeyframeAtCurrentFrame ? 'Update Camera Key' : `Key Camera @ ${currentFrame}` }}</span>
                </button>
                <button
                    v-if="hasCameraKeyframeAtCurrentFrame"
                    type="button"
                    class="flex size-7 items-center justify-center rounded text-muted hover:bg-danger/10 hover:text-danger"
                    title="Delete camera keyframe"
                    @click="emit('delete-camera-keyframe')"
                >
                    <span class="material-icons text-sm">delete_outline</span>
                </button>
            </div>

            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="text-[10px] text-muted">Pan X</label>
                    <input
                        type="number"
                        :value="Math.round(evaluatedCamera.x * 10) / 10"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                        @change="emit('update-camera', { x: Number(($event.target as HTMLInputElement).value) || 0 })"
                    />
                </div>
                <div>
                    <label class="text-[10px] text-muted">Pan Y</label>
                    <input
                        type="number"
                        :value="Math.round(evaluatedCamera.y * 10) / 10"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                        @change="emit('update-camera', { y: Number(($event.target as HTMLInputElement).value) || 0 })"
                    />
                </div>
                <div>
                    <label class="text-[10px] text-muted">Zoom</label>
                    <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max="10"
                        :value="Math.round(evaluatedCamera.zoom * 100) / 100"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                        @change="emit('update-camera', { zoom: Math.max(0.1, Number(($event.target as HTMLInputElement).value) || 1) })"
                    />
                </div>
                <div>
                    <label class="text-[10px] text-muted">Roll (°)</label>
                    <input
                        type="number"
                        :value="Math.round(evaluatedCamera.rotation * 10) / 10"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                        @change="emit('update-camera', { rotation: Number(($event.target as HTMLInputElement).value) || 0 })"
                    />
                </div>
            </div>

            <div v-if="activeCameraKeyframe" class="flex flex-wrap gap-1 pt-0.5">
                <button
                    v-for="mode in interpolationModes"
                    :key="mode.id"
                    type="button"
                    class="rounded border px-1.5 py-0.5 text-[10px] transition-colors"
                    :class="activeCameraKeyframe.interpolation === mode.id
                        ? 'border-primary bg-primary-light text-primary-dark font-semibold'
                        : 'border-border bg-background text-muted hover:text-text'"
                    @click="emit('update-camera-interpolation', mode.id)"
                >
                    {{ mode.label }}
                </button>
            </div>
            </div>
        </section>

        <!-- Scene Audio Track -->
        <section class="p-2.5 space-y-2">
            <div class="flex items-center justify-between">
                <button
                    type="button"
                    class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted"
                    @click="toggleSection('audio')"
                >
                    <span class="material-icons text-xs">{{ openSections.audio ? 'expand_more' : 'chevron_right' }}</span>
                    <span>Scene Audio</span>
                </button>
                <button
                    type="button"
                    class="text-[10px] font-semibold text-primary-dark hover:underline"
                    @click="emit('upload-audio')"
                >
                    {{ clip.scene.audio ? 'Replace' : 'Import Audio' }}
                </button>
            </div>

            <div v-show="openSections.audio" class="space-y-2">

            <div v-if="clip.scene.audio" class="rounded-control border border-border bg-background p-2 space-y-2">
                <div class="flex items-center justify-between gap-1">
                    <div class="flex items-center gap-1.5 min-w-0">
                        <span class="material-icons text-sm text-primary shrink-0">audiotrack</span>
                        <span class="truncate text-[11px] font-medium text-text">{{ clip.scene.audio.name }}</span>
                    </div>
                    <div class="flex items-center gap-0.5 shrink-0">
                        <button
                            type="button"
                            class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                            :title="clip.scene.audio.muted ? 'Unmute audio' : 'Mute audio'"
                            @click="emit('update-audio', { muted: !clip.scene.audio.muted })"
                        >
                            <span class="material-icons text-sm">{{ clip.scene.audio.muted ? 'volume_off' : 'volume_up' }}</span>
                        </button>
                        <button
                            type="button"
                            class="flex size-6 items-center justify-center rounded text-muted hover:bg-danger/10 hover:text-danger"
                            title="Remove audio track"
                            @click="emit('remove-audio')"
                        >
                            <span class="material-icons text-sm">close</span>
                        </button>
                    </div>
                </div>

                <div>
                    <div class="flex justify-between text-[10px] text-muted mb-0.5">
                        <span>Volume</span>
                        <span class="font-mono">{{ Math.round(clip.scene.audio.volume * 100) }}%</span>
                    </div>
                    <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        :value="clip.scene.audio.volume"
                        class="w-full accent-primary"
                        @input="emit('update-audio', { volume: Number(($event.target as HTMLInputElement).value) })"
                    />
                </div>
            </div>
            <p v-else class="text-[11px] text-muted">
                No audio attached to this scene. Import MP3, WAV, or OGG to sync with playback.
            </p>
            </div>
        </section>
    </div>
</template>
