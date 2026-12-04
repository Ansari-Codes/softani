<script setup lang="ts">
import { ref, watch } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import UiInput from '@/ui/UiInput.vue'
import UiModal from '@/ui/UiModal.vue'
import type { AddObjectKind } from '../types'

const props = withDefaults(defineProps<{
    modelValue: boolean
    allowImageImport?: boolean
    allowFfobjImport?: boolean
    hasDesignerObjects?: boolean
}>(), {
    allowImageImport: false,
    allowFfobjImport: false,
    hasDesignerObjects: false
})

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
    create: [kind: AddObjectKind, sides: number]
    'import-svg': []
    'import-image': []
    'import-ffobj': []
    'import-designer': []
}>()

const selectedKind = ref<AddObjectKind>('rect')
const sides = ref(5)
const starPoints = ref(5)

interface ObjectChoice {
    kind: AddObjectKind
    label: string
    icon: string
    description: string
    category: 'shapes' | 'paths' | 'media'
}

const choices: ObjectChoice[] = [
    { kind: 'rect', label: 'Rectangle', icon: 'crop_square', description: 'Box or card shape', category: 'shapes' },
    { kind: 'rounded-rect', label: 'Rounded Rect', icon: 'rounded_corner', description: 'Rectangle with smooth corners', category: 'shapes' },
    { kind: 'ellipse', label: 'Ellipse', icon: 'circle', description: 'Circle or oval shape', category: 'shapes' },
    { kind: 'triangle', label: 'Triangle', icon: 'change_history', description: 'Three-sided regular polygon', category: 'shapes' },
    { kind: 'polygon', label: 'Polygon', icon: 'hexagon', description: 'Custom multi-sided polygon', category: 'shapes' },
    { kind: 'star', label: 'Star', icon: 'star_outline', description: 'Multi-pointed star', category: 'shapes' },
    { kind: 'line', label: 'Line Segment', icon: 'horizontal_rule', description: 'Straight line with endpoints', category: 'paths' },
    { kind: 'curve', label: 'Smooth Curve', icon: 'show_chart', description: 'Editable Bézier anchor curve', category: 'paths' },
    { kind: 'custom-polygon', label: 'Draw Polygon', icon: 'pentagon', description: 'Click canvas to place vertices', category: 'paths' },
    { kind: 'custom-pen', label: 'Freeform Pen', icon: 'gesture', description: 'Drag on canvas to sketch', category: 'paths' },
    { kind: 'text', label: 'Text Box', icon: 'title', description: 'Editable typography text', category: 'media' }
]

watch(() => props.modelValue, open => {
    if (open) selectedKind.value = 'rect'
})

function close() {
    emit('update:modelValue', false)
}

function handleCreate() {
    const sideCount = selectedKind.value === 'star'
        ? Math.max(3, Math.min(20, Math.round(starPoints.value)))
        : Math.max(3, Math.min(20, Math.round(sides.value)))

    emit('create', selectedKind.value, sideCount)
    close()
}

function handleImportSvg() {
    close()
    emit('import-svg')
}

function handleImportImage() {
    close()
    emit('import-image')
}

function handleImportFfobj() {
    close()
    emit('import-ffobj')
}

function handleImportDesigner() {
    close()
    emit('import-designer')
}
</script>

<template>
    <UiModal
        :model-value="modelValue"
        title="Add Object to Canvas"
        description="Choose a shape, path, or text object to place on your design."
        size="lg"
        @update:model-value="emit('update:modelValue', $event)"
        @close="close"
    >
        <div class="space-y-3.5">
            <!-- Shapes Grid -->
            <div>
                <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Basic Shapes</h3>
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <button
                        v-for="choice in choices.filter(c => c.category === 'shapes')"
                        :key="choice.kind"
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border p-2.5 text-left transition-all duration-150"
                        :class="[
                            selectedKind === choice.kind
                                ? 'border-primary bg-primary-light/60 shadow-panel ring-2 ring-primary/20'
                                : 'border-border bg-surface hover:border-primary/50 hover:bg-background'
                        ]"
                        @click="selectedKind = choice.kind"
                    >
                        <span class="material-icons text-lg text-primary-dark">{{ choice.icon }}</span>
                        <span class="mt-1.5 text-xs font-semibold text-text">{{ choice.label }}</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">{{ choice.description }}</span>
                    </button>
                </div>
            </div>

            <!-- Vector Paths Grid -->
            <div>
                <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Vector & Drawing Paths</h3>
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                        v-for="choice in choices.filter(c => c.category === 'paths')"
                        :key="choice.kind"
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border p-2.5 text-left transition-all duration-150"
                        :class="[
                            selectedKind === choice.kind
                                ? 'border-primary bg-primary-light/60 shadow-panel ring-2 ring-primary/20'
                                : 'border-border bg-surface hover:border-primary/50 hover:bg-background'
                        ]"
                        @click="selectedKind = choice.kind"
                    >
                        <span class="material-icons text-lg text-primary-dark">{{ choice.icon }}</span>
                        <span class="mt-1.5 text-xs font-semibold text-text">{{ choice.label }}</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">{{ choice.description }}</span>
                    </button>
                </div>
            </div>

            <!-- Typography & Import -->
            <div>
                <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Typography & Media</h3>
                <div class="grid grid-cols-2 gap-2" :class="(allowImageImport || allowFfobjImport || hasDesignerObjects) ? 'sm:grid-cols-3' : ''">
                    <button
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border p-2.5 text-left transition-all duration-150"
                        :class="[
                            selectedKind === 'text'
                                ? 'border-primary bg-primary-light/60 shadow-panel ring-2 ring-primary/20'
                                : 'border-border bg-surface hover:border-primary/50 hover:bg-background'
                        ]"
                        @click="selectedKind = 'text'"
                    >
                        <span class="material-icons text-lg text-primary-dark">title</span>
                        <span class="mt-1.5 text-xs font-semibold text-text">Text Object</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">Insert editable styled text</span>
                    </button>

                    <button
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border border-border bg-surface p-2.5 text-left transition-all duration-150 hover:border-primary/50 hover:bg-background"
                        @click="handleImportSvg"
                    >
                        <span class="material-icons text-lg text-primary-dark">upload_file</span>
                        <span class="mt-1.5 text-xs font-semibold text-text">Import SVG File</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">Load external vector artwork</span>
                    </button>

                    <button
                        v-if="allowImageImport"
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border border-border bg-surface p-2.5 text-left transition-all duration-150 hover:border-primary/50 hover:bg-background"
                        @click="handleImportImage"
                    >
                        <span class="material-icons text-lg text-primary-dark">add_photo_alternate</span>
                        <span class="mt-1.5 text-xs font-semibold text-text">Import Image</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">PNG, JPG, WebP sprite or prop</span>
                    </button>

                    <button
                        v-if="allowFfobjImport"
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border border-border bg-surface p-2.5 text-left transition-all duration-150 hover:border-primary/50 hover:bg-background"
                        @click="handleImportFfobj"
                    >
                        <span class="material-icons text-lg text-primary-dark">inventory_2</span>
                        <span class="mt-1.5 text-xs font-semibold text-text">Import .ffobj</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">Reusable Designer character/prop</span>
                    </button>

                    <button
                        v-if="hasDesignerObjects"
                        type="button"
                        class="flex min-h-16 flex-col items-start rounded-panel border border-primary/40 bg-secondary/50 p-2.5 text-left transition-all duration-150 hover:border-primary hover:bg-primary-light/50"
                        @click="handleImportDesigner"
                    >
                        <span class="material-icons text-lg text-primary-dark">dashboard_customize</span>
                        <span class="mt-1.5 text-xs font-semibold text-primary-dark">From Designer Mode</span>
                        <span class="mt-0.5 text-[11px] leading-4 text-muted">Insert objects from Designer tab</span>
                    </button>
                </div>
            </div>

            <!-- Extra Parameters -->
            <div v-if="selectedKind === 'polygon'" class="max-w-48 rounded-panel border border-border bg-background p-3">
                <UiInput
                    :model-value="sides"
                    type="number"
                    label="Polygon Sides"
                    size="sm"
                    min="3"
                    max="20"
                    @update:model-value="sides = Number($event)"
                />
            </div>

            <div v-if="selectedKind === 'star'" class="max-w-48 rounded-panel border border-border bg-background p-3">
                <UiInput
                    :model-value="starPoints"
                    type="number"
                    label="Star Points"
                    size="sm"
                    min="3"
                    max="16"
                    @update:model-value="starPoints = Number($event)"
                />
            </div>
        </div>

        <template #footer>
            <UiButton mode="ghost" @click="close">Cancel</UiButton>
            <UiButton mode="primary" @click="handleCreate">
                <span class="material-icons text-sm">add</span>
                <span>
                    {{ selectedKind === 'custom-polygon' ? 'Start Drawing Polygon' : selectedKind === 'custom-pen' ? 'Start Drawing Pen' : 'Add to Canvas' }}
                </span>
            </UiButton>
        </template>
    </UiModal>
</template>
