<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import UiColorPicker from '@/ui/UiColorPicker.vue'
import UiInput from '@/ui/UiInput.vue'
import UiSelect from '@/ui/UiSelect.vue'
import UiTabs from '@/ui/UiTabs.vue'
import CompPresetLibrary from './CompPresetLibrary.vue'
import type {
    AlignDirection,
    AnchorType,
    BoundingBox,
    DesignerObject,
    DesignerPreset,
    PathAnchor,
    PathQuality,
    Tool
} from '../types'
import {
    getObjectParentId,
    getWorldTransform,
    wouldCreateCycle
} from '@/funcs/hierarchy.fun'

type PropertyKey =
    | 'name'
    | 'x'
    | 'y'
    | 'rotation'
    | 'scaleX'
    | 'scaleY'
    | 'opacity'
    | 'pivotX'
    | 'pivotY'
    | 'fillMode'
    | 'fill'
    | 'gradientAngle'
    | 'strokeMode'
    | 'stroke'
    | 'strokeWidth'
    | 'strokeOpacity'
    | 'strokeDash'
    | 'strokeLinecap'
    | 'strokeLinejoin'
    | 'radius'
    | 'closed'
    | 'text'
    | 'fontSize'
    | 'fontWeight'
    | 'textAlign'

const props = withDefaults(defineProps<{
    selectedObject: DesignerObject | null
    selectedObjects: DesignerObject[]
    allObjects: DesignerObject[]
    selectionBounds: BoundingBox | null
    selectedCount: number
    selectedAnchorIndices: number[]
    tool: Tool
    width: number
    height: number
    presets: DesignerPreset[]
}>(), {
    presets: () => []
})

const emit = defineEmits<{
    'update:width': [value: number]
    'update:height': [value: number]
    'update-property': [key: PropertyKey, value: string | number | boolean]
    'update-world-position': [axis: 'x' | 'y', value: number]
    reparent: [objectId: string, newParentId: string | null]
    'parent-selection': []
    'unparent-selection': []
    'set-anchor-type': [indices: number[], type: AnchorType]
    'align-anchors': [direction: AlignDirection]
    'distribute-anchors': [direction: 'distribute-h' | 'distribute-v']
    'delete-selected-anchors': []
    'optimize-path': [quality: PathQuality]
    align: [direction: AlignDirection]
    delete: []
    duplicate: []
    'export-selection': []
    'create-preset': [name: string, category: string]
    'apply-preset': [presetId: string]
    'insert-preset': [presetId: string]
    'rename-preset': [presetId: string, name: string]
    'duplicate-preset': [presetId: string]
    'delete-preset': [presetId: string]
}>()

const activeTab = ref<'properties' | 'presets'>('properties')
const isLockedRatio = ref(false)
const selectedQuality = ref<PathQuality>('balanced')

const panelTabs = computed(() => [
    { id: 'properties', label: 'Properties', icon: 'tune' },
    { id: 'presets', label: 'Presets', icon: 'bookmarks', badge: props.presets.length }
])

const aspectRatio = computed(() =>
    props.width > 0 && props.height > 0 ? props.width / props.height : 1
)

function handleWidthChange(val: string) {
    const num = Number(val)
    if (!Number.isFinite(num) || num <= 0) return
    emit('update:width', num)
    if (isLockedRatio.value && aspectRatio.value > 0) {
        emit('update:height', Math.round(num / aspectRatio.value))
    }
}

function handleHeightChange(val: string) {
    const num = Number(val)
    if (!Number.isFinite(num) || num <= 0) return
    emit('update:height', num)
    if (isLockedRatio.value && aspectRatio.value > 0) {
        emit('update:width', Math.round(num * aspectRatio.value))
    }
}

function flipHorizontal() {
    if (!props.selectedObject) return
    emit('update-property', 'scaleX', -props.selectedObject.scaleX)
}

function flipVertical() {
    if (!props.selectedObject) return
    emit('update-property', 'scaleY', -props.selectedObject.scaleY)
}

const currentParentId = computed(() => {
    if (!props.selectedObject) return 'root'
    return getObjectParentId(props.selectedObject) ?? 'root'
})

const parentOptions = computed(() => {
    const target = props.selectedObject
    if (!target) return [{ label: 'Canvas Root (No Parent)', value: 'root' }]
    return [
        { label: 'Canvas Root (No Parent)', value: 'root' },
        ...props.allObjects
            .filter(o => o.id !== target.id && !wouldCreateCycle(target.id, o.id, props.allObjects))
            .map(o => ({ label: o.name, value: o.id }))
    ]
})

const currentParentName = computed(() => {
    if (!props.selectedObject) return ''
    const pid = getObjectParentId(props.selectedObject)
    if (!pid) return ''
    return props.allObjects.find(o => o.id === pid)?.name ?? ''
})

const worldTransform = computed(() => {
    if (!props.selectedObject) return null
    return getWorldTransform(props.selectedObject, props.allObjects)
})

// Pivot Presets
const pivotPresets = [
    { label: 'Top-Left', x: 0, y: 0 },
    { label: 'Top-Center', x: 0.5, y: 0 },
    { label: 'Top-Right', x: 1, y: 0 },
    { label: 'Center-Left', x: 0, y: 0.5 },
    { label: 'Center', x: 0.5, y: 0.5 },
    { label: 'Center-Right', x: 1, y: 0.5 },
    { label: 'Bottom-Left', x: 0, y: 1 },
    { label: 'Bottom-Center', x: 0.5, y: 1 },
    { label: 'Bottom-Right', x: 1, y: 1 }
]

function setPivotPreset(pX: number, pY: number) {
    emit('update-property', 'pivotX', pX)
    emit('update-property', 'pivotY', pY)
}

const currentPivotX = computed(() =>
    props.selectedObject?.pivotX !== undefined ? props.selectedObject.pivotX : 0.5
)
const currentPivotY = computed(() =>
    props.selectedObject?.pivotY !== undefined ? props.selectedObject.pivotY : 0.5
)

// Active single selected anchor
const currentSingleAnchor = computed<PathAnchor | null>(() => {
    if (!props.selectedObject?.anchors || props.selectedAnchorIndices.length !== 1) {
        return null
    }
    return props.selectedObject.anchors[props.selectedAnchorIndices[0]] ?? null
})

const strokeDashOptions = [
    { label: 'Solid Line', value: '' },
    { label: 'Dashed (6 4)', value: '6 4' },
    { label: 'Dotted (2 3)', value: '2 3' },
    { label: 'Long Dash (12 6)', value: '12 6' }
]

const linecapOptions = [
    { label: 'Round', value: 'round' },
    { label: 'Square', value: 'square' },
    { label: 'Butt', value: 'butt' }
]

const linejoinOptions = [
    { label: 'Round', value: 'round' },
    { label: 'Miter', value: 'miter' },
    { label: 'Bevel', value: 'bevel' }
]

function openPresetCaptureTab() {
    activeTab.value = 'presets'
}
</script>

<template>
    <aside class="flex w-72 shrink-0 flex-col border-l border-border bg-surface select-none">
        <!-- Inspector Top Tabs -->
        <div class="border-b border-border p-2 bg-surface">
            <UiTabs v-model="activeTab" :tabs="panelTabs" mini />
        </div>

        <!-- TAB 2: PRESET LIBRARY -->
        <CompPresetLibrary
            v-if="activeTab === 'presets'"
            :presets="presets"
            :selected-objects="selectedObjects"
            @create-preset="(name, cat) => emit('create-preset', name, cat)"
            @apply-preset="emit('apply-preset', $event)"
            @insert-preset="emit('insert-preset', $event)"
            @rename-preset="(id, name) => emit('rename-preset', id, name)"
            @duplicate-preset="emit('duplicate-preset', $event)"
            @delete-preset="emit('delete-preset', $event)"
        />

        <!-- TAB 1A: DIRECT SELECTION ANCHOR INSPECTOR -->
        <div
            v-else-if="tool === 'pointer' && selectedObject && selectedAnchorIndices.length > 0"
            class="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5"
        >
            <div class="rounded-card border border-primary/30 bg-primary-light/40 p-3">
                <div class="flex items-center justify-between">
                    <span class="text-xs font-semibold text-primary-dark">Vector Anchor Mode</span>
                    <span class="text-[10px] text-muted">{{ selectedAnchorIndices.length }} selected</span>
                </div>
                <p class="mt-1 text-[11px] text-text leading-4">
                    Convert anchor curve types or align vertices.
                </p>
            </div>

            <section class="space-y-2">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Anchor Type</h3>
                <div class="grid grid-cols-3 gap-1.5 rounded-control border border-border bg-background p-1">
                    <button
                        type="button"
                        class="flex flex-col items-center justify-center gap-1 rounded py-2 text-center transition-all"
                        :class="currentSingleAnchor?.type === 'corner'
                            ? 'bg-primary text-white shadow-2xs font-semibold'
                            : 'text-text hover:bg-surface hover:text-primary'"
                        @click="emit('set-anchor-type', selectedAnchorIndices, 'corner')"
                    >
                        <span class="material-icons text-base">crop_square</span>
                        <span class="text-[10px]">Corner</span>
                    </button>
                    <button
                        type="button"
                        class="flex flex-col items-center justify-center gap-1 rounded py-2 text-center transition-all"
                        :class="currentSingleAnchor?.type === 'smooth'
                            ? 'bg-primary text-white shadow-2xs font-semibold'
                            : 'text-text hover:bg-surface hover:text-primary'"
                        @click="emit('set-anchor-type', selectedAnchorIndices, 'smooth')"
                    >
                        <span class="material-icons text-base">radio_button_unchecked</span>
                        <span class="text-[10px]">Smooth</span>
                    </button>
                    <button
                        type="button"
                        class="flex flex-col items-center justify-center gap-1 rounded py-2 text-center transition-all"
                        :class="currentSingleAnchor?.type === 'symmetric'
                            ? 'bg-primary text-white shadow-2xs font-semibold'
                            : 'text-text hover:bg-surface hover:text-primary'"
                        @click="emit('set-anchor-type', selectedAnchorIndices, 'symmetric')"
                    >
                        <span class="material-icons text-base rotate-45">crop_square</span>
                        <span class="text-[10px]">Symmetric</span>
                    </button>
                </div>
            </section>

            <section v-if="selectedAnchorIndices.length >= 2" class="space-y-2">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Align Selected Anchors</h3>
                <div class="grid grid-cols-6 gap-1 rounded-control border border-border bg-background p-1">
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" @click="emit('align-anchors', 'left')"><span class="material-icons text-base">align_horizontal_left</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" @click="emit('align-anchors', 'center-h')"><span class="material-icons text-base">align_horizontal_center</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" @click="emit('align-anchors', 'right')"><span class="material-icons text-base">align_horizontal_right</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" @click="emit('align-anchors', 'top')"><span class="material-icons text-base">align_vertical_top</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" @click="emit('align-anchors', 'center-v')"><span class="material-icons text-base">align_vertical_center</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" @click="emit('align-anchors', 'bottom')"><span class="material-icons text-base">align_vertical_bottom</span></button>
                </div>
            </section>

            <div class="pt-3 border-t border-border">
                <UiButton mode="ghost" class="w-full text-xs text-danger hover:bg-danger/10" @click="emit('delete-selected-anchors')">
                    <span class="material-icons text-sm">delete</span>
                    <span>Delete Selected Anchors (Del)</span>
                </UiButton>
            </div>
        </div>

        <!-- TAB 1B: MULTI-OBJECT SELECTION MODE -->
        <div v-else-if="selectedCount > 1" class="min-h-0 flex-1 space-y-4 p-3.5 overflow-y-auto">
            <div class="rounded-card border border-border bg-secondary/50 p-3 text-center">
                <span class="flex size-9 mx-auto items-center justify-center rounded-xl bg-primary-light text-primary-dark mb-1.5">
                    <span class="material-icons text-lg">select_all</span>
                </span>
                <p class="text-sm font-semibold text-foreground">{{ selectedCount }} objects selected</p>
                <p v-if="selectionBounds" class="mt-0.5 font-mono text-[10px] text-muted">
                    Bounds: {{ Math.round(selectionBounds.x) }}, {{ Math.round(selectionBounds.y) }} · {{ Math.round(selectionBounds.width) }}×{{ Math.round(selectionBounds.height) }}
                </p>
            </div>

            <!-- Alignment Tools -->
            <section class="space-y-2">
                <h3 class="text-xs font-semibold uppercase tracking-wide text-muted">Align Selection</h3>
                <div class="grid grid-cols-6 gap-1 rounded-control border border-border bg-background p-1">
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" title="Align Left" @click="emit('align', 'left')"><span class="material-icons text-base">align_horizontal_left</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" title="Align Center Horizontal" @click="emit('align', 'center-h')"><span class="material-icons text-base">align_horizontal_center</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" title="Align Right" @click="emit('align', 'right')"><span class="material-icons text-base">align_horizontal_right</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" title="Align Top" @click="emit('align', 'top')"><span class="material-icons text-base">align_vertical_top</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" title="Align Center Vertical" @click="emit('align', 'center-v')"><span class="material-icons text-base">align_vertical_center</span></button>
                    <button type="button" class="size-8 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text" title="Align Bottom" @click="emit('align', 'bottom')"><span class="material-icons text-base">align_vertical_bottom</span></button>
                </div>
            </section>

            <!-- Distribute Tools -->
            <section class="space-y-2">
                <h3 class="text-xs font-semibold uppercase tracking-wide text-muted">Distribute Spacing</h3>
                <div class="grid grid-cols-2 gap-2">
                    <UiButton mode="outline" class="w-full text-xs" @click="emit('align', 'distribute-h')">
                        <span class="material-icons text-sm">view_week</span>
                        <span>Horizontal</span>
                    </UiButton>
                    <UiButton mode="outline" class="w-full text-xs" @click="emit('align', 'distribute-v')">
                        <span class="material-icons text-sm">table_rows</span>
                        <span>Vertical</span>
                    </UiButton>
                </div>
            </section>

            <!-- Hierarchy & Preset Actions -->
            <div class="space-y-2 pt-2 border-t border-border">
                <UiButton mode="primary" class="w-full text-xs" @click="emit('parent-selection')">
                    <span class="material-icons text-sm">account_tree</span>
                    <span>Make Children of Last Selected</span>
                </UiButton>
                <UiButton mode="outline" class="w-full text-xs" @click="emit('unparent-selection')">
                    <span class="material-icons text-sm">subdirectory_arrow_left</span>
                    <span>Move Selected to Root</span>
                </UiButton>
                <UiButton mode="secondary" class="w-full text-xs" @click="openPresetCaptureTab">
                    <span class="material-icons text-sm">bookmark_add</span>
                    <span>Save as Multi-Object Preset</span>
                </UiButton>
                <div class="grid grid-cols-2 gap-2">
                    <UiButton mode="outline" class="w-full text-xs" @click="emit('duplicate')">
                        <span class="material-icons text-sm">content_copy</span>
                        <span>Duplicate</span>
                    </UiButton>
                    <UiButton mode="ghost" class="w-full text-xs text-danger hover:bg-danger/10" @click="emit('delete')">
                        <span class="material-icons text-sm">delete</span>
                        <span>Delete</span>
                    </UiButton>
                </div>
            </div>
        </div>

        <!-- TAB 1C: SINGLE OBJECT INSPECTOR -->
        <div v-else-if="selectedObject" class="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5">
            <!-- Object Name & Kind -->
            <div>
                <div class="mb-1 flex items-center justify-between">
                    <label class="text-[11px] font-semibold uppercase tracking-wider text-muted">Name</label>
                    <span class="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-primary-dark uppercase">
                        {{ selectedObject.kind }}
                    </span>
                </div>
                <UiInput
                    :model-value="selectedObject.name"
                    size="sm"
                    @update:model-value="emit('update-property', 'name', $event)"
                />
            </div>

            <!-- Parent Hierarchy Control -->
            <section class="space-y-2 pt-2 border-t border-border">
                <div class="flex items-center justify-between">
                    <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Hierarchy Parent</h3>
                    <button
                        v-if="currentParentId !== 'root'"
                        type="button"
                        class="text-[10px] font-semibold text-primary-dark hover:underline"
                        @click="emit('reparent', selectedObject.id, null)"
                    >
                        Move to Root
                    </button>
                </div>
                <UiSelect
                    :model-value="currentParentId"
                    :options="parentOptions"
                    mini
                    @update:model-value="emit('reparent', selectedObject.id, $event === 'root' ? null : String($event))"
                />
                <div
                    v-if="currentParentName"
                    class="flex items-center gap-1 rounded bg-secondary px-2 py-1 text-[11px] text-primary-dark font-medium border border-border"
                >
                    <span class="material-icons text-sm">account_tree</span>
                    <span class="truncate">Child of: <strong>{{ currentParentName }}</strong></span>
                </div>
            </section>

            <!-- Local & World Coordinates -->
            <section class="space-y-3 pt-2 border-t border-border">
                <div class="flex items-center justify-between">
                    <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">
                        {{ currentParentName ? 'Local Transform' : 'Canvas Transform' }}
                    </h3>
                    <div class="flex items-center gap-1">
                        <button type="button" class="size-6 flex items-center justify-center rounded text-muted hover:bg-secondary hover:text-text" title="Flip horizontally" @click="flipHorizontal">
                            <span class="material-icons text-sm">flip</span>
                        </button>
                        <button type="button" class="size-6 flex items-center justify-center rounded text-muted hover:bg-secondary hover:text-text rotate-90" title="Flip vertically" @click="flipVertical">
                            <span class="material-icons text-sm">flip</span>
                        </button>
                    </div>
                </div>

                <!-- Local X & Y -->
                <div class="grid grid-cols-2 gap-2">
                    <UiInput
                        :model-value="Math.round(selectedObject.x * 10) / 10"
                        type="number"
                        :label="currentParentName ? 'Local X' : 'X (Canvas)'"
                        size="sm"
                        @update:model-value="emit('update-property', 'x', Number($event))"
                    >
                        <template #suffix>px</template>
                    </UiInput>
                    <UiInput
                        :model-value="Math.round(selectedObject.y * 10) / 10"
                        type="number"
                        :label="currentParentName ? 'Local Y' : 'Y (Canvas)'"
                        size="sm"
                        @update:model-value="emit('update-property', 'y', Number($event))"
                    >
                        <template #suffix>px</template>
                    </UiInput>
                </div>

                <!-- World Coordinate Readout & Edit (always visible when parented so local vs world is explicit) -->
                <div
                    v-if="worldTransform"
                    class="rounded-panel border border-border bg-background/70 p-2 space-y-1.5"
                >
                    <div class="flex items-center justify-between text-[10px] text-muted">
                        <span class="font-semibold uppercase tracking-wider">World Coordinates</span>
                        <span class="font-mono">
                            Rot {{ Math.round(worldTransform.rotation) }}° · Scale {{ Math.round(worldTransform.scaleX * 100) / 100 }}×{{ Math.round(worldTransform.scaleY * 100) / 100 }}
                        </span>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <UiInput
                            :model-value="Math.round(worldTransform.x * 10) / 10"
                            type="number"
                            label="World X"
                            size="sm"
                            @update:model-value="emit('update-world-position', 'x', Number($event))"
                        />
                        <UiInput
                            :model-value="Math.round(worldTransform.y * 10) / 10"
                            type="number"
                            label="World Y"
                            size="sm"
                            @update:model-value="emit('update-world-position', 'y', Number($event))"
                        />
                    </div>
                </div>

                <!-- Dimensions with aspect ratio lock -->
                <div class="flex items-center gap-2">
                    <div class="grid grid-cols-2 gap-2 flex-1">
                        <UiInput
                            :model-value="width"
                            type="number"
                            label="W"
                            size="sm"
                            :disabled="['line'].includes(selectedObject.kind)"
                            @update:model-value="handleWidthChange"
                        />
                        <UiInput
                            :model-value="height"
                            type="number"
                            label="H"
                            size="sm"
                            :disabled="['line'].includes(selectedObject.kind)"
                            @update:model-value="handleHeightChange"
                        />
                    </div>
                    <button
                        type="button"
                        class="size-8 mt-5 flex items-center justify-center rounded-control border transition-colors"
                        :class="isLockedRatio ? 'border-primary bg-primary-light text-primary-dark' : 'border-border text-muted hover:bg-secondary'"
                        :title="isLockedRatio ? 'Constrain proportions (locked)' : 'Constrain proportions (unlocked)'"
                        @click="isLockedRatio = !isLockedRatio"
                    >
                        <span class="material-icons text-sm">{{ isLockedRatio ? 'lock' : 'lock_open' }}</span>
                    </button>
                </div>

                <!-- Local Rotation & Scale -->
                <div class="grid grid-cols-3 gap-1.5">
                    <UiInput
                        :model-value="Math.round(selectedObject.rotation)"
                        type="number"
                        label="Rotation"
                        size="sm"
                        @update:model-value="emit('update-property', 'rotation', Number($event))"
                    >
                        <template #suffix>°</template>
                    </UiInput>
                    <UiInput
                        :model-value="Math.round(selectedObject.scaleX * 100) / 100"
                        type="number"
                        label="Scale X"
                        size="sm"
                        step="0.1"
                        @update:model-value="emit('update-property', 'scaleX', Number($event))"
                    />
                    <UiInput
                        :model-value="Math.round(selectedObject.scaleY * 100) / 100"
                        type="number"
                        label="Scale Y"
                        size="sm"
                        step="0.1"
                        @update:model-value="emit('update-property', 'scaleY', Number($event))"
                    />
                </div>

                <!-- Opacity -->
                <UiInput
                    :model-value="Math.round(selectedObject.opacity * 100)"
                    type="number"
                    label="Opacity"
                    size="sm"
                    min="0"
                    max="100"
                    @update:model-value="emit('update-property', 'opacity', Math.max(0, Math.min(1, Number($event) / 100)))"
                >
                    <template #suffix>%</template>
                </UiInput>

                <!-- Pivot Grid -->
                <div class="space-y-1.5 pt-1">
                    <div class="flex items-center justify-between">
                        <label class="text-[10px] uppercase font-semibold text-muted">Pivot / Origin</label>
                        <span class="text-[10px] text-muted">{{ Math.round(currentPivotX * 100) }}%, {{ Math.round(currentPivotY * 100) }}%</span>
                    </div>
                    <div class="flex items-center gap-3">
                        <div class="grid grid-cols-3 gap-1 size-14 p-1 rounded border border-border bg-background shrink-0">
                            <button
                                v-for="p in pivotPresets"
                                :key="p.label"
                                type="button"
                                class="size-3 rounded-xs transition-colors"
                                :class="Math.abs(currentPivotX - p.x) < 0.05 && Math.abs(currentPivotY - p.y) < 0.05
                                    ? 'bg-primary ring-1 ring-primary'
                                    : 'bg-border-strong hover:bg-primary/50'"
                                :title="p.label"
                                @click="setPivotPreset(p.x, p.y)"
                            />
                        </div>
                        <span class="text-[11px] text-muted leading-4">
                            Pivot controls rotation &amp; scale origin for this node and children.
                        </span>
                    </div>
                </div>
            </section>

            <!-- Vector Path Geometry -->
            <section
                v-if="['line', 'curve', 'pen', 'polygon', 'star'].includes(selectedObject.kind)"
                class="space-y-3 pt-2 border-t border-border"
            >
                <div class="flex items-center justify-between">
                    <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Vector Geometry</h3>
                    <span class="text-[10px] font-mono text-muted">
                        {{ selectedObject.anchors?.length || selectedObject.points?.length || 0 }} anchors
                    </span>
                </div>

                <label class="flex items-center gap-2 cursor-pointer text-xs text-text">
                    <input
                        type="checkbox"
                        :checked="selectedObject.closed ?? ['polygon', 'star'].includes(selectedObject.kind)"
                        class="size-4 accent-primary"
                        @change="emit('update-property', 'closed', ($event.target as HTMLInputElement).checked)"
                    />
                    <span>Closed Vector Path</span>
                </label>

                <div class="rounded-panel border border-border bg-background p-2.5 space-y-2">
                    <div class="flex items-center justify-between">
                        <span class="text-[11px] font-semibold text-text">Optimize Anchors</span>
                    </div>
                    <div class="grid grid-cols-3 gap-1">
                        <button
                            v-for="q in (['precise', 'balanced', 'simplified'] as PathQuality[])"
                            :key="q"
                            type="button"
                            class="rounded py-1 text-center text-[10px] capitalize transition-colors"
                            :class="selectedQuality === q ? 'bg-primary text-white font-medium' : 'bg-surface text-text hover:bg-secondary'"
                            @click="selectedQuality = q"
                        >
                            {{ q }}
                        </button>
                    </div>
                    <UiButton mode="outline" class="w-full text-xs !py-1" @click="emit('optimize-path', selectedQuality)">
                        <span class="material-icons text-sm">auto_fix_high</span>
                        <span>Simplify Path</span>
                    </UiButton>
                </div>
            </section>

            <!-- Fill / Background -->
            <section
                v-if="!['group', 'line', 'svg', 'image'].includes(selectedObject.kind)"
                class="space-y-3 pt-2 border-t border-border"
            >
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Fill</h3>
                <UiSelect
                    :model-value="selectedObject.fillMode"
                    :options="[
                        { label: 'Solid Color', value: 'solid' },
                        { label: 'Linear Gradient', value: 'gradient' },
                        { label: 'None (Transparent)', value: 'none' }
                    ]"
                    mini
                    @update:model-value="emit('update-property', 'fillMode', String($event))"
                />

                <template v-if="selectedObject.fillMode !== 'none'">
                    <UiColorPicker
                        :model-value="selectedObject.fill"
                        mini
                        @update:model-value="emit('update-property', 'fill', $event)"
                    />
                    <div v-if="selectedObject.fillMode === 'gradient'" class="space-y-1">
                        <div class="flex items-center justify-between text-xs text-muted">
                            <span>Gradient Angle</span>
                            <span>{{ selectedObject.gradientAngle || 45 }}°</span>
                        </div>
                        <input
                            type="range"
                            min="0"
                            max="360"
                            :value="selectedObject.gradientAngle || 45"
                            class="w-full accent-primary"
                            @input="emit('update-property', 'gradientAngle', Number(($event.target as HTMLInputElement).value))"
                        />
                    </div>
                </template>
            </section>

            <!-- Stroke / Outline -->
            <section
                v-if="!['group', 'svg', 'text', 'image'].includes(selectedObject.kind)"
                class="space-y-3 pt-2 border-t border-border"
            >
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Stroke / Border</h3>
                <UiSelect
                    :model-value="selectedObject.strokeMode"
                    :options="[
                        { label: 'Solid Color', value: 'solid' },
                        { label: 'Gradient', value: 'gradient' },
                        { label: 'None', value: 'none' }
                    ]"
                    mini
                    @update:model-value="emit('update-property', 'strokeMode', String($event))"
                />

                <template v-if="selectedObject.strokeMode !== 'none'">
                    <UiColorPicker
                        :model-value="selectedObject.stroke"
                        mini
                        @update:model-value="emit('update-property', 'stroke', $event)"
                    />
                    <div class="grid grid-cols-2 gap-2">
                        <UiInput
                            :model-value="selectedObject.strokeWidth"
                            type="number"
                            label="Width"
                            size="sm"
                            min="0"
                            max="64"
                            @update:model-value="emit('update-property', 'strokeWidth', Number($event))"
                        >
                            <template #suffix>px</template>
                        </UiInput>
                        <UiSelect
                            label="Line Cap"
                            :model-value="selectedObject.strokeLinecap || 'round'"
                            :options="linecapOptions"
                            mini
                            @update:model-value="emit('update-property', 'strokeLinecap', String($event))"
                        />
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <UiSelect
                            label="Dash Style"
                            :model-value="selectedObject.strokeDash || ''"
                            :options="strokeDashOptions"
                            mini
                            @update:model-value="emit('update-property', 'strokeDash', String($event))"
                        />
                        <UiSelect
                            label="Line Join"
                            :model-value="selectedObject.strokeLinejoin || 'round'"
                            :options="linejoinOptions"
                            mini
                            @update:model-value="emit('update-property', 'strokeLinejoin', String($event))"
                        />
                    </div>
                </template>
            </section>

            <!-- Corner Radius -->
            <section v-if="selectedObject.kind === 'rect'" class="space-y-2 pt-2 border-t border-border">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Corner Radius</h3>
                <UiInput
                    :model-value="selectedObject.radius"
                    type="number"
                    size="sm"
                    min="0"
                    max="100"
                    @update:model-value="emit('update-property', 'radius', Number($event))"
                >
                    <template #suffix>px</template>
                </UiInput>
            </section>

            <!-- Typography -->
            <section v-if="selectedObject.kind === 'text'" class="space-y-3 pt-2 border-t border-border">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-muted">Typography</h3>
                <UiInput
                    :model-value="selectedObject.text || ''"
                    label="Text Content"
                    size="sm"
                    @update:model-value="emit('update-property', 'text', $event)"
                />
                <div class="grid grid-cols-2 gap-2">
                    <UiInput
                        :model-value="selectedObject.fontSize || 18"
                        type="number"
                        label="Font Size"
                        size="sm"
                        min="8"
                        max="144"
                        @update:model-value="emit('update-property', 'fontSize', Number($event))"
                    >
                        <template #suffix>px</template>
                    </UiInput>
                    <UiSelect
                        label="Weight"
                        :model-value="selectedObject.fontWeight || 'normal'"
                        :options="[
                            { label: 'Normal', value: 'normal' },
                            { label: 'Medium', value: '500' },
                            { label: 'Bold', value: 'bold' },
                            { label: 'Extra Bold', value: '800' }
                        ]"
                        mini
                        @update:model-value="emit('update-property', 'fontWeight', String($event))"
                    />
                </div>
                <UiSelect
                    label="Alignment"
                    :model-value="selectedObject.textAlign || 'left'"
                    :options="[
                        { label: 'Align Left', value: 'left' },
                        { label: 'Align Center', value: 'center' },
                        { label: 'Align Right', value: 'right' }
                    ]"
                    mini
                    @update:model-value="emit('update-property', 'textAlign', String($event))"
                />
            </section>

            <!-- Bottom Actions -->
            <div class="space-y-2 border-t border-border pt-3">
                <UiButton mode="secondary" class="w-full text-xs !py-1.5" @click="openPresetCaptureTab">
                    <span class="material-icons text-sm">bookmark_add</span>
                    <span>Save State as Preset</span>
                </UiButton>
                <div class="grid grid-cols-2 gap-2">
                    <UiButton mode="outline" class="w-full text-xs !py-1.5" @click="emit('duplicate')">
                        <span class="material-icons text-sm">content_copy</span>
                        <span>Duplicate</span>
                    </UiButton>
                    <UiButton mode="outline" class="w-full text-xs !py-1.5" @click="emit('export-selection')">
                        <span class="material-icons text-sm">download</span>
                        <span>Export</span>
                    </UiButton>
                </div>

                <UiButton mode="ghost" class="w-full text-xs text-danger hover:bg-danger/10" @click="emit('delete')">
                    <span class="material-icons text-sm">delete</span>
                    <span>Delete Object</span>
                </UiButton>
            </div>
        </div>

        <!-- TAB 1D: NO SELECTION PLACEHOLDER -->
        <div v-else class="flex min-h-64 flex-1 flex-col items-center justify-center p-6 text-center">
            <span class="flex size-12 items-center justify-center rounded-2xl bg-secondary text-subtle mb-3">
                <span class="material-icons text-2xl">tune</span>
            </span>
            <p class="text-sm font-semibold text-text">No object selected</p>
            <p class="mt-1 text-xs text-muted leading-5">
                Click objects on the canvas or layer tree to edit hierarchy &amp; properties, or switch to Presets.
            </p>
        </div>
    </aside>
</template>
