<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import type { DesignerObject, DesignerPreset } from '../types'
import { renderObjectPathD, svgTransform } from '@/funcs/rendering.fun'
import { getLinearGradientCoordinates, paintValue } from '@/funcs/rendering.fun'
import { checkPresetKindCompatibility } from '@/funcs/preset.fun'
import {
    computeWorldBounds,
    getWorldMatrix,
    matrixToSvgTransform
} from '@/funcs/hierarchy.fun'

const props = defineProps<{
    presets: DesignerPreset[]
    selectedObjects: DesignerObject[]
}>()

const emit = defineEmits<{
    'create-preset': [name: string, category: string]
    'apply-preset': [presetId: string]
    'insert-preset': [presetId: string]
    'rename-preset': [presetId: string, name: string]
    'duplicate-preset': [presetId: string]
    'delete-preset': [presetId: string]
}>()

const searchQuery = ref('')
const activeCategory = ref('All')
const newPresetName = ref('')
const newPresetCategory = ref('General')
const renamingId = ref<string | null>(null)
const renameDraft = ref('')

const categories = computed(() => {
    const set = new Set<string>(['All'])
    for (const p of props.presets) {
        if (p.category) set.add(p.category)
    }
    return Array.from(set)
})

const filteredPresets = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    return props.presets.filter(p => {
        if (activeCategory.value !== 'All' && p.category !== activeCategory.value) return false
        if (!q) return true
        return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    })
})

function handleCreateClick() {
    if (props.selectedObjects.length === 0) return
    const fallbackName = props.selectedObjects.length === 1
        ? `${props.selectedObjects[0].name} State`
        : `Composition (${props.selectedObjects.length})`
    emit(
        'create-preset',
        newPresetName.value.trim() || fallbackName,
        newPresetCategory.value.trim() || 'General'
    )
    newPresetName.value = ''
}

function beginRename(preset: DesignerPreset) {
    renamingId.value = preset.id
    renameDraft.value = preset.name
}

function commitRename(preset: DesignerPreset) {
    if (renamingId.value !== preset.id) return
    const clean = renameDraft.value.trim()
    if (clean && clean !== preset.name) {
        emit('rename-preset', preset.id, clean)
    }
    renamingId.value = null
}

function isQuickCompatible(preset: DesignerPreset): boolean {
    if (preset.elements.length === 1 && props.selectedObjects.length === 1) {
        return checkPresetKindCompatibility(preset.elements[0].kind, props.selectedObjects[0].kind) !== 'incompatible'
    }
    return props.selectedObjects.length > 0
}

/**
 * Reconstructs temporary synthetic objects for live mini SVG thumbnail rendering.
 */
function buildPreviewData(preset: DesignerPreset): {
    viewBox: string
    objects: DesignerObject[]
} {
    const objs: DesignerObject[] = preset.elements.map(el => ({
        id: `${preset.id}_${el.slotId}`,
        name: el.slotName,
        kind: el.kind,
        locked: false,
        ...el.state,
        parentId: el.parentSlotId ? `${preset.id}_${el.parentSlotId}` : null,
        groupId: null
    }))

    const visible = objs.filter(o => o.kind !== 'group' && !o.hidden)
    const basis = visible.length > 0 ? visible : objs
    if (basis.length === 0) {
        return { viewBox: '0 0 100 100', objects: [] }
    }

    const bounds = basis.map(o => computeWorldBounds(o, objs))
    const left = Math.min(...bounds.map(b => b.x))
    const top = Math.min(...bounds.map(b => b.y))
    const right = Math.max(...bounds.map(b => b.x + b.width))
    const bottom = Math.max(...bounds.map(b => b.y + b.height))
    const w = Math.max(10, right - left)
    const h = Math.max(10, bottom - top)
    const pad = Math.max(w, h) * 0.14

    return {
        viewBox: `${left - pad} ${top - pad} ${w + pad * 2} ${h + pad * 2}`,
        objects: objs
    }
}

function previewTransform(obj: DesignerObject, all: DesignerObject[]): string {
    if (obj.parentId !== undefined) {
        return matrixToSvgTransform(getWorldMatrix(obj, all))
    }
    return svgTransform(obj)
}
</script>

<template>
    <div class="flex min-h-0 flex-1 flex-col text-xs select-none">
        <!-- Create Preset Capture Box -->
        <section class="border-b border-border p-3 space-y-2 bg-background/50">
            <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold uppercase tracking-wider text-muted">Save Current State</span>
                <span class="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-primary-dark">
                    {{ selectedObjects.length }} selected
                </span>
            </div>

            <div class="grid grid-cols-5 gap-1.5">
                <input
                    v-model="newPresetName"
                    type="text"
                    placeholder="Preset name (e.g. Happy)"
                    class="col-span-3 rounded border border-border bg-surface px-2 py-1 text-xs text-text outline-none focus:border-primary"
                    @keydown.enter.prevent="handleCreateClick"
                />
                <input
                    v-model="newPresetCategory"
                    type="text"
                    placeholder="Collection"
                    class="col-span-2 rounded border border-border bg-surface px-2 py-1 text-xs text-text outline-none focus:border-primary"
                    @keydown.enter.prevent="handleCreateClick"
                />
            </div>

            <UiButton
                mode="primary"
                class="w-full text-xs !py-1.5"
                :disabled="selectedObjects.length === 0"
                @click="handleCreateClick"
            >
                <span class="material-icons text-sm">bookmark_add</span>
                <span>Save Selection as Preset</span>
            </UiButton>
        </section>

        <!-- Search & Collection Filter -->
        <section class="border-b border-border p-2.5 space-y-2">
            <div class="flex items-center gap-1.5 rounded-control border border-border bg-background px-2 py-1">
                <span class="material-icons text-sm text-muted">search</span>
                <input
                    v-model="searchQuery"
                    type="text"
                    placeholder="Filter presets..."
                    class="w-full min-w-0 bg-transparent text-xs text-text outline-none placeholder:text-subtle"
                />
            </div>

            <div v-if="categories.length > 1" class="flex flex-wrap gap-1">
                <button
                    v-for="cat in categories"
                    :key="cat"
                    type="button"
                    class="rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors"
                    :class="activeCategory === cat
                        ? 'bg-primary text-white'
                        : 'bg-secondary text-muted hover:text-text'"
                    @click="activeCategory = cat"
                >
                    {{ cat }}
                </button>
            </div>
        </section>

        <!-- Preset Cards List -->
        <div class="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-2">
            <div v-if="filteredPresets.length === 0" class="py-8 text-center text-muted">
                <span class="material-icons text-3xl text-subtle block mb-1">bookmarks</span>
                <p class="font-medium text-text">No presets saved</p>
                <p class="mt-1 text-[11px] leading-4">
                    Select one or more objects on the canvas to snapshot and reuse states here.
                </p>
            </div>

            <article
                v-for="preset in filteredPresets"
                :key="preset.id"
                class="rounded-panel border border-border bg-surface p-2 shadow-2xs transition-colors hover:border-primary/50"
            >
                <div class="flex items-start gap-2">
                    <!-- Mini SVG Preview -->
                    <div class="size-12 shrink-0 overflow-hidden rounded border border-border bg-canvas flex items-center justify-center">
                        <svg
                            class="size-full"
                            :viewBox="buildPreviewData(preset).viewBox"
                            preserveAspectRatio="xMidYMid meet"
                        >
                            <defs>
                                <template
                                    v-for="obj in buildPreviewData(preset).objects"
                                    :key="`${preset.id}-${obj.id}-g`"
                                >
                                    <linearGradient
                                        v-if="obj.fillMode === 'gradient'"
                                        :id="`${obj.id}-fill-gradient`"
                                        v-bind="getLinearGradientCoordinates(obj.gradientAngle || 45)"
                                    >
                                        <stop offset="0%" :stop-color="obj.fill" />
                                        <stop offset="100%" stop-color="#C084FC" />
                                    </linearGradient>
                                </template>
                            </defs>
                            <g
                                v-for="obj in buildPreviewData(preset).objects.filter(o => o.kind !== 'group' && !o.hidden)"
                                :key="obj.id"
                                :transform="previewTransform(obj, buildPreviewData(preset).objects)"
                                :opacity="obj.opacity"
                            >
                                <rect
                                    v-if="obj.kind === 'rect'"
                                    :width="obj.width"
                                    :height="obj.height"
                                    :rx="obj.radius"
                                    :fill="paintValue(obj, 'fill')"
                                    :stroke="paintValue(obj, 'stroke')"
                                    :stroke-width="obj.strokeWidth"
                                />
                                <ellipse
                                    v-else-if="obj.kind === 'ellipse'"
                                    :cx="obj.width / 2"
                                    :cy="obj.height / 2"
                                    :rx="obj.width / 2"
                                    :ry="obj.height / 2"
                                    :fill="paintValue(obj, 'fill')"
                                    :stroke="paintValue(obj, 'stroke')"
                                    :stroke-width="obj.strokeWidth"
                                />
                                <path
                                    v-else-if="['polygon', 'star', 'line', 'curve', 'pen'].includes(obj.kind)"
                                    :d="renderObjectPathD(obj)"
                                    :fill="paintValue(obj, 'fill')"
                                    :stroke="paintValue(obj, 'stroke')"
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

                    <!-- Info & Inline Rename -->
                    <div class="min-w-0 flex-1">
                        <input
                            v-if="renamingId === preset.id"
                            v-model="renameDraft"
                            autofocus
                            class="w-full rounded border border-primary bg-background px-1.5 py-0.5 text-xs font-semibold outline-none"
                            @keydown.enter.prevent="commitRename(preset)"
                            @keydown.esc="renamingId = null"
                            @blur="commitRename(preset)"
                        />
                        <div v-else class="flex items-center justify-between gap-1">
                            <p class="truncate font-semibold text-text" :title="preset.name">{{ preset.name }}</p>
                            <div class="flex items-center gap-0.5 shrink-0">
                                <button
                                    type="button"
                                    class="size-5 flex items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                                    title="Rename preset"
                                    @click="beginRename(preset)"
                                >
                                    <span class="material-icons text-[13px]">edit</span>
                                </button>
                                <button
                                    type="button"
                                    class="size-5 flex items-center justify-center rounded text-muted hover:bg-secondary hover:text-primary"
                                    title="Duplicate preset"
                                    @click="emit('duplicate-preset', preset.id)"
                                >
                                    <span class="material-icons text-[13px]">content_copy</span>
                                </button>
                                <button
                                    type="button"
                                    class="size-5 flex items-center justify-center rounded text-muted hover:bg-danger/10 hover:text-danger"
                                    title="Delete preset"
                                    @click="emit('delete-preset', preset.id)"
                                >
                                    <span class="material-icons text-[13px]">delete_outline</span>
                                </button>
                            </div>
                        </div>

                        <div class="mt-1 flex items-center gap-1.5 text-[10px] text-muted">
                            <span class="rounded bg-secondary px-1.5 py-0.2 text-primary-dark font-medium">
                                {{ preset.category }}
                            </span>
                            <span>
                                {{ preset.elements.length }} {{ preset.elements.length === 1 ? 'object' : 'objects' }}
                            </span>
                        </div>
                    </div>
                </div>

                <!-- Actions -->
                <div class="mt-2 grid grid-cols-2 gap-1.5 pt-1.5 border-t border-border/60">
                    <button
                        type="button"
                        class="flex items-center justify-center gap-1 rounded-control px-2 py-1 text-[11px] font-semibold transition-colors"
                        :class="isQuickCompatible(preset)
                            ? 'bg-primary text-white hover:bg-primary-hover'
                            : 'bg-secondary text-primary-dark hover:bg-primary-light'"
                        title="Apply saved preset state to target canvas object(s)"
                        @click="emit('apply-preset', preset.id)"
                    >
                        <span class="material-icons text-xs">auto_fix_high</span>
                        <span>Apply</span>
                    </button>
                    <button
                        type="button"
                        class="flex items-center justify-center gap-1 rounded-control border border-border bg-background px-2 py-1 text-[11px] font-medium text-text hover:bg-secondary transition-colors"
                        title="Insert preset as brand-new canvas objects"
                        @click="emit('insert-preset', preset.id)"
                    >
                        <span class="material-icons text-xs text-primary">add_box</span>
                        <span>Insert New</span>
                    </button>
                </div>
            </article>
        </div>
    </div>
</template>
