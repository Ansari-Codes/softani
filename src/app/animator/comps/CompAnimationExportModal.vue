<script setup lang="ts">
import { ref, watch } from 'vue'
import UiModal from '@/ui/UiModal.vue'
import UiButton from '@/ui/UiButton.vue'

export type ExportFormat = 'webm' | 'png-sequence' | 'project'
export type ExportScope = 'clip' | 'sequence'

export interface AnimationExportOptions {
    format: ExportFormat
    scope: ExportScope
    width: number
    height: number
    startFrame: number
    endFrame: number
    fps: number
}

const props = withDefaults(defineProps<{
    open: boolean
    startFrame: number
    endFrame: number
    fps: number
    sceneWidth?: number
    sceneHeight?: number
    clipCount?: number
    activeClipName?: string
    isExporting?: boolean
    exportProgress?: number
    exportStatus?: string
}>(), {
    sceneWidth: 800,
    sceneHeight: 600,
    clipCount: 1,
    activeClipName: 'Scene 1'
})

const emit = defineEmits<{
    close: []
    export: [options: AnimationExportOptions]
}>()

const selectedFormat = ref<ExportFormat>('webm')
const selectedScope = ref<ExportScope>('clip')
const width = ref(props.sceneWidth)
const height = ref(props.sceneHeight)

watch(() => props.open, isOpen => {
    if (isOpen) {
        width.value = props.sceneWidth
        height.value = props.sceneHeight
    }
})

function handleStartExport() {
    emit('export', {
        format: selectedFormat.value,
        scope: selectedScope.value,
        width: width.value,
        height: height.value,
        startFrame: props.startFrame,
        endFrame: props.endFrame,
        fps: props.fps
    })
}
</script>

<template>
    <UiModal :model-value="open" title="Export Animation" @close="emit('close')">
        <div class="space-y-4 text-xs select-none">
            <!-- Format Selection -->
            <div>
                <label class="font-semibold text-text">Export Format</label>
                <div class="mt-2 grid grid-cols-3 gap-2">
                    <button
                        type="button"
                        class="flex flex-col items-center justify-center p-3 rounded-card border text-center transition-all"
                        :class="selectedFormat === 'webm'
                            ? 'border-primary bg-primary-light/60 text-primary-dark font-medium shadow-xs'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        @click="selectedFormat = 'webm'"
                    >
                        <span class="material-icons text-2xl mb-1 text-primary">movie</span>
                        <span class="font-semibold text-xs">WebM Video</span>
                        <span class="text-[10px] text-muted">HTML5 Video</span>
                    </button>

                    <button
                        type="button"
                        class="flex flex-col items-center justify-center p-3 rounded-card border text-center transition-all"
                        :class="selectedFormat === 'png-sequence'
                            ? 'border-primary bg-primary-light/60 text-primary-dark font-medium shadow-xs'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        @click="selectedFormat = 'png-sequence'"
                    >
                        <span class="material-icons text-2xl mb-1 text-primary">photo_library</span>
                        <span class="font-semibold text-xs">PNG Frames</span>
                        <span class="text-[10px] text-muted">Image Sequence</span>
                    </button>

                    <button
                        type="button"
                        class="flex flex-col items-center justify-center p-3 rounded-card border text-center transition-all"
                        :class="selectedFormat === 'project'
                            ? 'border-primary bg-primary-light/60 text-primary-dark font-medium shadow-xs'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        @click="selectedFormat = 'project'"
                    >
                        <span class="material-icons text-2xl mb-1 text-primary">archive</span>
                        <span class="font-semibold text-xs">Project .ffproj</span>
                        <span class="text-[10px] text-muted">Editable Archive</span>
                    </button>
                </div>
            </div>

            <!-- Scope Selection (when format is media) -->
            <div v-if="selectedFormat !== 'project'">
                <label class="font-semibold text-text">Render Scope</label>
                <div class="mt-2 grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        class="flex items-center gap-2 rounded-control border p-2.5 text-left transition-colors"
                        :class="selectedScope === 'clip'
                            ? 'border-primary bg-primary-light/60 text-primary-dark font-semibold'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        @click="selectedScope = 'clip'"
                    >
                        <span class="material-icons text-base text-primary">movie</span>
                        <div class="min-w-0">
                            <p class="truncate text-xs">Active Clip</p>
                            <p class="truncate text-[10px] text-muted">{{ activeClipName }}</p>
                        </div>
                    </button>
                    <button
                        type="button"
                        class="flex items-center gap-2 rounded-control border p-2.5 text-left transition-colors"
                        :class="selectedScope === 'sequence'
                            ? 'border-primary bg-primary-light/60 text-primary-dark font-semibold'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        @click="selectedScope = 'sequence'"
                    >
                        <span class="material-icons text-base text-primary">playlist_play</span>
                        <div class="min-w-0">
                            <p class="text-xs">Full Sequence</p>
                            <p class="text-[10px] text-muted">{{ clipCount }} {{ clipCount === 1 ? 'clip' : 'clips' }} in order</p>
                        </div>
                    </button>
                </div>
            </div>

            <!-- Resolution Dimensions -->
            <div class="grid grid-cols-2 gap-3 pt-2">
                <div>
                    <label class="font-semibold text-text">Resolution Width (px)</label>
                    <input
                        v-model.number="width"
                        type="number"
                        min="100"
                        max="3840"
                        class="mt-1 w-full rounded border border-border bg-background px-3 py-1.5 font-mono text-xs text-text outline-none focus:border-primary"
                    />
                </div>
                <div>
                    <label class="font-semibold text-text">Resolution Height (px)</label>
                    <input
                        v-model.number="height"
                        type="number"
                        min="100"
                        max="2160"
                        class="mt-1 w-full rounded border border-border bg-background px-3 py-1.5 font-mono text-xs text-text outline-none focus:border-primary"
                    />
                </div>
            </div>

            <!-- Frame Range Summary -->
            <div class="rounded-control bg-secondary p-3 text-muted flex items-center justify-between">
                <span>Range: Frames {{ startFrame }} → {{ endFrame }} ({{ endFrame - startFrame + 1 }} frames)</span>
                <span class="font-mono text-primary-dark font-semibold">{{ fps }} FPS</span>
            </div>

            <!-- Exporting Progress Bar -->
            <div v-if="isExporting" class="space-y-1.5 pt-2">
                <div class="flex items-center justify-between text-[11px]">
                    <span class="text-primary font-medium">{{ exportStatus || 'Rendering frames...' }}</span>
                    <span class="font-mono text-muted">{{ exportProgress || 0 }}%</span>
                </div>
                <div class="h-2 w-full rounded-full bg-border overflow-hidden">
                    <div
                        class="h-full bg-primary transition-all duration-150"
                        :style="{ width: `${exportProgress || 0}%` }"
                    />
                </div>
            </div>

            <!-- Actions -->
            <div class="mt-4 flex justify-end gap-2 pt-2">
                <UiButton mode="secondary" :disabled="isExporting" @click="emit('close')">Cancel</UiButton>
                <UiButton
                    mode="primary"
                    :disabled="isExporting"
                    class="gap-1.5"
                    @click="handleStartExport"
                >
                    <span class="material-icons text-sm">{{ isExporting ? 'hourglass_top' : 'download' }}</span>
                    <span>{{ isExporting ? 'Exporting...' : 'Start Export' }}</span>
                </UiButton>
            </div>
        </div>
    </UiModal>
</template>
