<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { DesignerObject, DesignerPreset } from '@/app/designer/types'
import type {
    AnimationClip,
    CameraKeyframe,
    Interpolation,
    Keyframe,
    ProjectAsset,
    SceneCameraState
} from '@/app/animator/types'
import { getMultiObjectPropertyState } from '@/funcs/animation.fun'
import { getObjectParentId } from '@/funcs/hierarchy.fun'
import CompAnimatorPresetsSection from './CompAnimatorPresetsSection.vue'
import CompSceneProperties from './CompSceneProperties.vue'

const props = withDefaults(defineProps<{
    selectedObjects: DesignerObject[]
    allObjects: DesignerObject[]
    currentFrame: number
    hasKeyframeAtCurrentFrame: boolean
    activeKeyframe: Keyframe | null
    activeClip: AnimationClip
    assets: Record<string, ProjectAsset>
    evaluatedCamera: SceneCameraState
    hasCameraKeyframeAtCurrentFrame: boolean
    activeCameraKeyframe: CameraKeyframe | null
    presets: DesignerPreset[]
    width?: number
    collapsible?: boolean
    inspectorTab?: 'object' | 'scene'
}>(), {
    width: 272,
    collapsible: true,
    inspectorTab: 'object'
})

const emit = defineEmits<{
    'update-property': [key: keyof DesignerObject, value: unknown]
    'update-interpolation': [mode: Interpolation]
    'add-keyframe': []
    'delete-keyframe': []
    'apply-preset': [presetId: string]
    'create-preset': [name: string, category: string]
    'delete-preset': [presetId: string]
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
    'update:inspectorTab': [tab: 'object' | 'scene']
    collapse: []
}>()

const activeTab = ref<'object' | 'scene'>(props.inspectorTab)
watch(() => props.inspectorTab, v => { activeTab.value = v })

function setTab(tab: 'object' | 'scene') {
    activeTab.value = tab
    emit('update:inspectorTab', tab)
}

const openSections = ref({
    motion: true,
    transform: true,
    presets: true,
    typography: true
})

const showAddPresetForm = ref(false)

function toggleAddPresetForm() {
    openSections.value.presets = true
    showAddPresetForm.value = !showAddPresetForm.value
}

function toggleSection(key: keyof typeof openSections.value) {
    openSections.value[key] = !openSections.value[key]
}

const count = computed(() => props.selectedObjects.length)
const primaryObject = computed<DesignerObject | null>(() => props.selectedObjects[0] ?? null)

const referenceName = computed(() => {
    if (!primaryObject.value) return 'Root'
    const parentId = getObjectParentId(primaryObject.value) || primaryObject.value.relativeTo
    if (!parentId) return 'Root'
    const parent = props.allObjects.find(o => o.id === parentId)
    return parent ? parent.name : 'Root'
})

const interpolationModes: { id: Interpolation; name: string; icon: string; desc: string }[] = [
    { id: 'linear', name: 'Linear', icon: 'trending_flat', desc: 'Constant speed' },
    { id: 'ease-in', name: 'Ease In', icon: 'trending_down', desc: 'Starts slow, accelerates' },
    { id: 'ease-out', name: 'Ease Out', icon: 'trending_up', desc: 'Starts fast, decelerates' },
    { id: 'ease-in-out', name: 'Ease In-Out', icon: 'swap_calls', desc: 'Smooth start and end' },
    { id: 'hold', name: 'Hold', icon: 'pause', desc: 'Instant switch at next key' }
]

const currentInterpolation = computed(() =>
    props.activeKeyframe?.interpolation ?? 'linear'
)

// Computed multi-selection states
const propX = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.x * 10) / 10))
const propY = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.y * 10) / 10))
const propWidth = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.width * 10) / 10))
const propHeight = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.height * 10) / 10))
const propScaleX = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.scaleX * 100) / 100))
const propScaleY = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.scaleY * 100) / 100))
const propRotation = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.rotation)))
const propOpacity = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => Math.round(o.opacity * 100) / 100))
const propVisible = computed(() => getMultiObjectPropertyState(props.selectedObjects, o => !o.hidden))
</script>

<template>
    <aside
        class="flex shrink-0 flex-col border-l border-border bg-surface text-xs select-none overflow-y-auto"
        :style="{ width: `${width}px` }"
    >
        <header class="sticky top-0 z-10 flex h-9 shrink-0 items-center justify-between gap-1 border-b border-border px-2 bg-surface">
            <div class="flex items-center rounded bg-background p-0.5 border border-border text-[11px]">
                <button
                    type="button"
                    class="rounded px-2 py-0.5 font-medium transition-colors"
                    :class="activeTab === 'object' && count > 0
                        ? 'bg-primary text-white'
                        : 'text-muted hover:text-text'"
                    @click="setTab('object')"
                >
                    Object{{ count > 0 ? ` (${count})` : '' }}
                </button>
                <button
                    type="button"
                    class="rounded px-2 py-0.5 font-medium transition-colors"
                    :class="activeTab === 'scene' || count === 0
                        ? 'bg-primary text-white'
                        : 'text-muted hover:text-text'"
                    @click="setTab('scene')"
                >
                    Scene
                </button>
            </div>

            <div class="flex items-center gap-1">
                <span class="text-[10px] font-mono text-muted">F{{ currentFrame }}</span>
                <button
                    v-if="collapsible"
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Collapse Properties Panel (])"
                    @click="emit('collapse')"
                >
                    <span class="material-icons text-base">chevron_right</span>
                </button>
            </div>
        </header>

        <!-- Scene Properties Inspector when Scene tab active or nothing selected -->
        <CompSceneProperties
            v-if="activeTab === 'scene' || count === 0"
            :clip="activeClip"
            :assets="assets"
            :current-frame="currentFrame"
            :evaluated-camera="evaluatedCamera"
            :has-camera-keyframe-at-current-frame="hasCameraKeyframeAtCurrentFrame"
            :active-camera-keyframe="activeCameraKeyframe"
            @rename-clip="emit('rename-clip', $event)"
            @update-dimensions="(w, h) => emit('update-dimensions', w, h)"
            @update-background="emit('update-background', $event)"
            @upload-background-image="emit('upload-background-image')"
            @clear-background-image="emit('clear-background-image')"
            @update-scene-timing="emit('update-scene-timing', $event)"
            @extend-range-to-keyframes="emit('extend-range-to-keyframes')"
            @update-camera="emit('update-camera', $event)"
            @reset-camera="emit('reset-camera')"
            @add-camera-keyframe="emit('add-camera-keyframe')"
            @delete-camera-keyframe="emit('delete-camera-keyframe')"
            @update-camera-interpolation="emit('update-camera-interpolation', $event)"
            @upload-audio="emit('upload-audio')"
            @update-audio="emit('update-audio', $event)"
            @remove-audio="emit('remove-audio')"
        />

        <!-- Selected Object(s) Properties Inspector -->
        <div v-else class="divide-y divide-border">
            <!-- Header Banner & Keyframe Status -->
            <div class="p-3 bg-background/50">
                <div class="flex items-center justify-between">
                    <div class="min-w-0 pr-2">
                        <template v-if="count === 1 && primaryObject">
                            <h2 class="font-semibold text-text truncate max-w-44">{{ primaryObject.name }}</h2>
                            <p class="text-[10px] text-muted capitalize">{{ primaryObject.kind }} · Relative to: {{ referenceName }}</p>
                        </template>
                        <template v-else>
                            <h2 class="font-semibold text-text truncate max-w-44">{{ count }} Objects Selected</h2>
                            <p class="text-[10px] text-muted">Shared animatable properties</p>
                        </template>
                    </div>

                    <!-- Keyframe at Current Frame Badge -->
                    <span
                        v-if="hasKeyframeAtCurrentFrame"
                        class="flex items-center gap-1 rounded bg-primary-light px-2 py-0.5 text-[10px] font-semibold text-primary-dark shrink-0"
                    >
                        <span class="size-1.5 rounded-full bg-primary" />
                        <span>Keyframe</span>
                    </span>
                    <span
                        v-else
                        class="rounded bg-secondary px-2 py-0.5 text-[10px] text-muted shrink-0"
                    >
                        Interpolated
                    </span>
                </div>

                <!-- Add / Delete Keyframe Actions -->
                <div class="mt-2.5 flex items-center gap-1.5">
                    <button
                        v-if="!hasKeyframeAtCurrentFrame"
                        type="button"
                        class="flex flex-1 items-center justify-center gap-1 rounded bg-primary py-1.5 text-xs font-semibold text-white shadow-panel hover:bg-primary-dark transition-colors"
                        @click="emit('add-keyframe')"
                    >
                        <span class="material-icons text-sm">add_circle</span>
                        <span>Keyframe at Frame {{ currentFrame }}</span>
                    </button>
                    <button
                        v-else
                        type="button"
                        class="flex flex-1 items-center justify-center gap-1 rounded bg-secondary py-1.5 text-xs font-semibold text-primary-dark hover:bg-primary-light transition-colors"
                        @click="emit('add-keyframe')"
                    >
                        <span class="material-icons text-sm">check_circle</span>
                        <span>Update Keyframe</span>
                    </button>

                    <button
                        v-if="hasKeyframeAtCurrentFrame"
                        type="button"
                        class="flex size-7 items-center justify-center rounded text-muted hover:bg-danger/10 hover:text-danger"
                        title="Delete keyframe at current frame"
                        @click="emit('delete-keyframe')"
                    >
                        <span class="material-icons text-base">delete_outline</span>
                    </button>
                </div>
            </div>

            <!-- Outgoing Motion Interpolation (Collapsible) -->
            <div class="p-2.5">
                <button
                    type="button"
                    class="flex w-full items-center justify-between text-left"
                    @click="toggleSection('motion')"
                >
                    <span class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <span class="material-icons text-xs">{{ openSections.motion ? 'expand_more' : 'chevron_right' }}</span>
                        <span>Outgoing Motion</span>
                    </span>
                    <span class="font-mono text-[10px] text-primary uppercase">{{ currentInterpolation }}</span>
                </button>
                <div v-show="openSections.motion" class="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                        v-for="mode in interpolationModes"
                        :key="mode.id"
                        type="button"
                        class="flex items-center gap-1.5 rounded-control p-1.5 border text-left transition-colors"
                        :class="currentInterpolation === mode.id
                            ? 'border-primary bg-primary-light/60 text-primary-dark font-medium shadow-xs'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        :title="mode.desc"
                        @click="emit('update-interpolation', mode.id)"
                    >
                        <span class="material-icons text-sm text-primary">{{ mode.icon }}</span>
                        <div class="min-w-0">
                            <p class="text-[11px] leading-tight">{{ mode.name }}</p>
                        </div>
                    </button>
                </div>
            </div>

            <!-- Transform & Coordinates (Collapsible) -->
            <div class="p-2.5 space-y-2">
                <button
                    type="button"
                    class="flex w-full items-center justify-between text-left"
                    @click="toggleSection('transform')"
                >
                    <span class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <span class="material-icons text-xs">{{ openSections.transform ? 'expand_more' : 'chevron_right' }}</span>
                        <span>Transform</span>
                    </span>
                </button>

                <div v-show="openSections.transform" class="space-y-2">

                <!-- Position X & Y -->
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Position X</label>
                            <span v-if="propX.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            :value="propX.isMixed ? '' : propX.value"
                            :placeholder="propX.isMixed ? 'Mixed' : '0'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'x', Number(($event.target as HTMLInputElement).value))"
                        />
                    </div>
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Position Y</label>
                            <span v-if="propY.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            :value="propY.isMixed ? '' : propY.value"
                            :placeholder="propY.isMixed ? 'Mixed' : '0'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'y', Number(($event.target as HTMLInputElement).value))"
                        />
                    </div>
                </div>

                <!-- Width & Height -->
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Width</label>
                            <span v-if="propWidth.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            :value="propWidth.isMixed ? '' : propWidth.value"
                            :placeholder="propWidth.isMixed ? 'Mixed' : '10'"
                            min="1"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'width', Math.max(1, Number(($event.target as HTMLInputElement).value)))"
                        />
                    </div>
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Height</label>
                            <span v-if="propHeight.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            :value="propHeight.isMixed ? '' : propHeight.value"
                            :placeholder="propHeight.isMixed ? 'Mixed' : '10'"
                            min="1"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'height', Math.max(1, Number(($event.target as HTMLInputElement).value)))"
                        />
                    </div>
                </div>

                <!-- Scale X & Scale Y -->
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Scale X</label>
                            <span v-if="propScaleX.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            step="0.1"
                            :value="propScaleX.isMixed ? '' : propScaleX.value"
                            :placeholder="propScaleX.isMixed ? 'Mixed' : '1'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'scaleX', Number(($event.target as HTMLInputElement).value))"
                        />
                    </div>
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Scale Y</label>
                            <span v-if="propScaleY.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            step="0.1"
                            :value="propScaleY.isMixed ? '' : propScaleY.value"
                            :placeholder="propScaleY.isMixed ? 'Mixed' : '1'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'scaleY', Number(($event.target as HTMLInputElement).value))"
                        />
                    </div>
                </div>

                <!-- Rotation & Opacity -->
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Rotation (°)</label>
                            <span v-if="propRotation.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            :value="propRotation.isMixed ? '' : propRotation.value"
                            :placeholder="propRotation.isMixed ? 'Mixed' : '0'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'rotation', Number(($event.target as HTMLInputElement).value))"
                        />
                    </div>
                    <div>
                        <div class="flex items-center justify-between">
                            <label class="text-[10px] text-muted">Opacity</label>
                            <span v-if="propOpacity.isMixed" class="text-[9px] text-primary italic">Mixed</span>
                        </div>
                        <input
                            type="number"
                            step="0.05"
                            min="0"
                            max="1"
                            :value="propOpacity.isMixed ? '' : propOpacity.value"
                            :placeholder="propOpacity.isMixed ? 'Mixed' : '1'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-text outline-none focus:border-primary"
                            @change="emit('update-property', 'opacity', Math.max(0, Math.min(1, Number(($event.target as HTMLInputElement).value))))"
                        />
                    </div>
                </div>

                <!-- Visibility Toggle -->
                <div class="flex items-center justify-between pt-1">
                    <span class="text-xs text-text">Visibility</span>
                    <button
                        type="button"
                        class="flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors"
                        :class="propVisible.isMixed
                            ? 'bg-secondary text-primary font-medium'
                            : (propVisible.value ? 'text-primary bg-primary-light' : 'text-muted bg-secondary')"
                        @click="emit('update-property', 'hidden', propVisible.isMixed ? false : propVisible.value)"
                    >
                        <span class="material-icons text-sm">
                            {{ propVisible.isMixed ? 'indeterminate_check_box' : (propVisible.value ? 'visibility' : 'visibility_off') }}
                        </span>
                        <span>{{ propVisible.isMixed ? 'Mixed' : (propVisible.value ? 'Shown' : 'Hidden') }}</span>
                    </button>
                </div>
                </div>
            </div>

            <!-- Presets (Replaces Fill, Appearance & Pivot - Collapsible) -->
            <div class="p-2.5 space-y-2">
                <div class="flex items-center justify-between">
                    <button
                        type="button"
                        class="flex flex-1 items-center gap-1 text-left"
                        @click="toggleSection('presets')"
                    >
                        <span class="material-icons text-xs text-muted">{{ openSections.presets ? 'expand_more' : 'chevron_right' }}</span>
                        <span class="text-[10px] font-bold uppercase tracking-wider text-muted">Presets</span>
                        <span class="font-mono text-[10px] text-muted">({{ presets.length }})</span>
                    </button>
                    <button
                        type="button"
                        class="flex size-5 items-center justify-center rounded text-muted hover:bg-secondary hover:text-primary transition-colors"
                        title="Add Preset"
                        data-action="header-add-preset"
                        @click="toggleAddPresetForm"
                    >
                        <span class="material-icons text-sm">add</span>
                    </button>
                </div>

                <div v-show="openSections.presets">
                    <CompAnimatorPresetsSection
                        v-model:show-add-form="showAddPresetForm"
                        :presets="presets"
                        :selected-objects="selectedObjects"
                        :current-frame="currentFrame"
                        @apply-preset="emit('apply-preset', $event)"
                        @create-preset="(name, category) => emit('create-preset', name, category)"
                        @delete-preset="emit('delete-preset', $event)"
                    />
                </div>
            </div>

            <!-- Typography (for Text objects - Collapsible) -->
            <div v-if="count === 1 && primaryObject?.kind === 'text'" class="p-2.5 space-y-2">
                <button
                    type="button"
                    class="flex w-full items-center justify-between text-left"
                    @click="toggleSection('typography')"
                >
                    <span class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <span class="material-icons text-xs">{{ openSections.typography ? 'expand_more' : 'chevron_right' }}</span>
                        <span>Typography</span>
                    </span>
                </button>
                <div v-show="openSections.typography" class="space-y-2">
                <div>
                    <label class="text-[10px] text-muted">Text Content</label>
                    <input
                        type="text"
                        :value="primaryObject.text || ''"
                        class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 text-xs"
                        @input="emit('update-property', 'text', ($event.target as HTMLInputElement).value)"
                    />
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <label class="text-[10px] text-muted">Font Size</label>
                        <input
                            type="number"
                            min="8"
                            max="200"
                            :value="primaryObject.fontSize || 22"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                            @change="emit('update-property', 'fontSize', Math.max(8, Number(($event.target as HTMLInputElement).value) || 18))"
                        />
                    </div>
                    <div>
                        <label class="text-[10px] text-muted">Align</label>
                        <select
                            :value="primaryObject.textAlign || 'left'"
                            class="mt-0.5 w-full rounded border border-border bg-background px-2 py-1 text-xs"
                            @change="emit('update-property', 'textAlign', ($event.target as HTMLSelectElement).value)"
                        >
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                        </select>
                    </div>
                </div>
                </div>
            </div>
        </div>
    </aside>
</template>
