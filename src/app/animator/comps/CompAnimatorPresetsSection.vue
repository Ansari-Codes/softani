<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import type { DesignerObject, DesignerPreset } from '@/app/designer/types'
import { buildPresetPreviewData } from '@/funcs/preset.fun'
import {
    getLinearGradientCoordinates,
    paintValue,
    renderObjectPathD,
    worldSvgTransform
} from '@/funcs/rendering.fun'

const props = defineProps<{
    presets: DesignerPreset[]
    selectedObjects: DesignerObject[]
    currentFrame: number
    showAddForm?: boolean
}>()

const emit = defineEmits<{
    'update:showAddForm': [open: boolean]
    'apply-preset': [presetId: string]
    'create-preset': [name: string, category: string]
    'delete-preset': [presetId: string]
}>()

const uid = useId()
const selectedPresetId = ref<string | null>(props.presets[0]?.id ?? null)
const isAdding = ref(Boolean(props.showAddForm))
const newPresetName = ref('')
const newPresetCategory = ref('General')

watch(
    () => props.showAddForm,
    val => {
        if (val !== undefined) isAdding.value = val
    }
)

watch(
    () => props.presets,
    list => {
        if (list.length === 0) {
            selectedPresetId.value = null
            return
        }
        if (!selectedPresetId.value || !list.some(p => p.id === selectedPresetId.value)) {
            selectedPresetId.value = list[0].id
        }
    },
    { deep: true }
)

const selectedPreset = computed<DesignerPreset | null>(() =>
    props.presets.find(p => p.id === selectedPresetId.value) ?? null
)

const previewById = computed(() => {
    const map = new Map<string, ReturnType<typeof buildPresetPreviewData>>()
    for (const preset of props.presets) {
        map.set(preset.id, buildPresetPreviewData(preset))
    }
    return map
})

const selectionStatus = computed(() => {
    if (props.selectedObjects.length === 0) {
        return {
            suitable: false,
            message: 'Select one or more objects on the canvas or tree to create a preset.'
        }
    }
    return {
        suitable: true,
        message: `Captures ${props.selectedObjects.length} selected ${props.selectedObjects.length === 1 ? 'object' : 'objects'} at frame ${props.currentFrame}`
    }
})

function openAddForm() {
    isAdding.value = true
    emit('update:showAddForm', true)
    if (!newPresetName.value.trim() && props.selectedObjects.length > 0) {
        newPresetName.value = props.selectedObjects.length === 1
            ? `${props.selectedObjects[0].name} Pose`
            : `Composition (${props.selectedObjects.length})`
    }
}

function closeAddForm() {
    isAdding.value = false
    newPresetName.value = ''
    emit('update:showAddForm', false)
}

function handleCreate() {
    if (!selectionStatus.value.suitable) return
    const fallbackName = props.selectedObjects.length === 1
        ? `${props.selectedObjects[0].name} Pose`
        : `Composition (${props.selectedObjects.length})`
    emit(
        'create-preset',
        newPresetName.value.trim() || fallbackName,
        newPresetCategory.value.trim() || 'General'
    )
    closeAddForm()
}
</script>

<template>
    <div class="space-y-2" data-section="animator-presets">
        <!-- Empty State -->
        <div
            v-if="presets.length === 0 && !isAdding"
            class="rounded border border-dashed border-border bg-background/60 px-2.5 py-3.5 text-center text-[11px] text-muted space-y-2"
        >
            <p>No presets in this project yet.</p>
            <UiButton
                mode="secondary"
                class="!px-2.5 !py-1 !text-[11px]"
                data-action="add-preset-trigger"
                @click="openAddForm"
            >
                <span class="material-icons text-xs">add</span>
                <span>Add Preset</span>
            </UiButton>
        </div>

        <!-- Compact Presets List -->
        <div
            v-if="presets.length > 0"
            class="max-h-52 space-y-1 overflow-y-auto pr-0.5"
        >
            <div
                v-for="preset in presets"
                :key="preset.id"
                data-preset-card
                :data-preset-id="preset.id"
                class="group flex items-center gap-2 rounded border px-1.5 py-1.5 transition-colors cursor-pointer"
                :class="selectedPresetId === preset.id
                    ? 'border-primary bg-primary-light/35'
                    : 'border-border bg-background/70 hover:border-primary/50 hover:bg-secondary/40'"
                @click="selectedPresetId = preset.id"
                @dblclick="emit('apply-preset', preset.id)"
            >
                <!-- Mini SVG Preview -->
                <div class="size-7 shrink-0 overflow-hidden rounded border border-border bg-canvas flex items-center justify-center">
                    <svg
                        class="size-full"
                        :viewBox="previewById.get(preset.id)?.viewBox || '0 0 100 100'"
                        preserveAspectRatio="xMidYMid meet"
                    >
                        <defs>
                            <template
                                v-for="obj in previewById.get(preset.id)?.objects || []"
                                :key="`${uid}-${preset.id}-${obj.id}-g`"
                            >
                                <linearGradient
                                    v-if="obj.fillMode === 'gradient'"
                                    :id="`${uid}-${preset.id}-${obj.id}-fill-gradient`"
                                    v-bind="getLinearGradientCoordinates(obj.gradientAngle || 45)"
                                >
                                    <stop offset="0%" :stop-color="obj.fill" />
                                    <stop offset="100%" stop-color="#C084FC" />
                                </linearGradient>
                            </template>
                        </defs>
                        <g
                            v-for="obj in (previewById.get(preset.id)?.objects || []).filter(o => o.kind !== 'group' && !o.hidden)"
                            :key="obj.id"
                            :transform="worldSvgTransform(obj, previewById.get(preset.id)?.objects || [], true)"
                            :opacity="obj.opacity"
                        >
                            <rect
                                v-if="obj.kind === 'rect'"
                                :width="obj.width"
                                :height="obj.height"
                                :rx="obj.radius"
                                :fill="paintValue(obj, 'fill', `${uid}-${preset.id}-`)"
                                :stroke="paintValue(obj, 'stroke', `${uid}-${preset.id}-`)"
                                :stroke-width="obj.strokeWidth"
                            />
                            <ellipse
                                v-else-if="obj.kind === 'ellipse'"
                                :cx="obj.width / 2"
                                :cy="obj.height / 2"
                                :rx="obj.width / 2"
                                :ry="obj.height / 2"
                                :fill="paintValue(obj, 'fill', `${uid}-${preset.id}-`)"
                                :stroke="paintValue(obj, 'stroke', `${uid}-${preset.id}-`)"
                                :stroke-width="obj.strokeWidth"
                            />
                            <path
                                v-else-if="['polygon', 'star', 'line', 'curve', 'pen'].includes(obj.kind)"
                                :d="renderObjectPathD(obj)"
                                :fill="paintValue(obj, 'fill', `${uid}-${preset.id}-`)"
                                :stroke="paintValue(obj, 'stroke', `${uid}-${preset.id}-`)"
                                :stroke-width="obj.strokeWidth"
                            />
                            <text
                                v-else-if="obj.kind === 'text'"
                                x="0"
                                :y="obj.fontSize || 18"
                                :font-size="obj.fontSize || 18"
                                :fill="obj.fill"
                            >
                                {{ obj.text || 'T' }}
                            </text>
                        </g>
                    </svg>
                </div>

                <!-- Preset Name, Category & Element Count -->
                <div class="min-w-0 flex-1">
                    <p class="truncate text-[11px] font-semibold text-text" :title="preset.name">
                        {{ preset.name }}
                    </p>
                    <p class="truncate text-[10px] text-muted">
                        <span v-if="preset.category">{{ preset.category }} · </span>
                        <span>{{ preset.elements.length }} {{ preset.elements.length === 1 ? 'object' : 'objects' }}</span>
                    </p>
                </div>

                <!-- Compact Apply & Remove Actions -->
                <div class="flex shrink-0 items-center gap-0.5" @click.stop>
                    <button
                        type="button"
                        class="flex size-5 items-center justify-center rounded text-primary hover:bg-primary hover:text-white transition-colors"
                        title="Apply preset"
                        data-action="apply-row-preset"
                        @click="emit('apply-preset', preset.id)"
                    >
                        <span class="material-icons text-[14px]">auto_fix_high</span>
                    </button>
                    <button
                        type="button"
                        class="flex size-5 items-center justify-center rounded text-muted hover:bg-danger/10 hover:text-danger transition-colors"
                        title="Remove preset"
                        data-action="remove-row-preset"
                        @click="emit('delete-preset', preset.id)"
                    >
                        <span class="material-icons text-[14px]">delete_outline</span>
                    </button>
                </div>
            </div>
        </div>

        <!-- Add Preset Inline Form -->
        <div
            v-if="isAdding"
            class="rounded border border-primary/50 bg-background/80 p-2 space-y-1.5"
            data-section="add-preset-form"
        >
            <p
                class="text-[10px] leading-4"
                :class="selectionStatus.suitable ? 'text-muted' : 'text-warning'"
            >
                {{ selectionStatus.message }}
            </p>
            <div class="grid grid-cols-5 gap-1.5">
                <input
                    v-model="newPresetName"
                    type="text"
                    placeholder="Preset name..."
                    class="col-span-3 rounded border border-border bg-surface px-2 py-1 text-xs text-text outline-none focus:border-primary"
                    @keydown.enter.prevent="handleCreate"
                    @keydown.esc.prevent="closeAddForm"
                />
                <input
                    v-model="newPresetCategory"
                    type="text"
                    placeholder="Category"
                    class="col-span-2 rounded border border-border bg-surface px-2 py-1 text-xs text-text outline-none focus:border-primary"
                    @keydown.enter.prevent="handleCreate"
                    @keydown.esc.prevent="closeAddForm"
                />
            </div>
            <div class="flex items-center justify-end gap-1.5">
                <UiButton
                    mode="ghost"
                    class="!px-2 !py-1 !text-[11px]"
                    @click="closeAddForm"
                >
                    Cancel
                </UiButton>
                <UiButton
                    mode="primary"
                    class="!px-2.5 !py-1 !text-[11px]"
                    data-action="save-preset"
                    :disabled="!selectionStatus.suitable"
                    @click="handleCreate"
                >
                    Save Preset
                </UiButton>
            </div>
        </div>

        <!-- Bottom Action Bar: Apply Selected & Add Preset -->
        <div class="flex items-center gap-1.5 pt-0.5">
            <UiButton
                v-if="presets.length > 0"
                mode="primary"
                class="flex-1 !px-2 !py-1.5 !text-[11px] truncate"
                data-action="apply-selected-preset"
                :disabled="!selectedPreset"
                @click="selectedPreset && emit('apply-preset', selectedPreset.id)"
            >
                <span class="material-icons text-xs">auto_fix_high</span>
                <span class="truncate">{{ selectedPreset ? `Apply ${selectedPreset.name}` : 'Apply' }}</span>
            </UiButton>
            <UiButton
                v-if="presets.length > 0 && !isAdding"
                mode="secondary"
                class="!px-2.5 !py-1.5 !text-[11px] shrink-0"
                data-action="add-preset-trigger"
                @click="openAddForm"
            >
                <span class="material-icons text-xs">add</span>
                <span>Add Preset</span>
            </UiButton>
        </div>
    </div>
</template>
