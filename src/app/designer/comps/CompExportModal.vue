<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import UiModal from '@/ui/UiModal.vue'

const props = defineProps<{
    modelValue: boolean
    hasSelection: boolean
    selectedCount: number
}>()

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
    'export': [format: 'svg' | 'png' | 'json', scope: 'all' | 'selection', scale: number]
    'copy-svg': [scope: 'all' | 'selection']
}>()

const format = ref<'svg' | 'png' | 'json'>('svg')
const scope = ref<'all' | 'selection'>('all')
const pngScale = ref<number>(2)

function close() {
    emit('update:modelValue', false)
}

function handleExport() {
    emit('export', format.value, scope.value, pngScale.value)
    close()
}

function handleCopySvg() {
    emit('copy-svg', scope.value)
    close()
}
</script>

<template>
    <UiModal
        :model-value="modelValue"
        title="Export Design"
        description="Choose your export format, resolution, and scope."
        size="md"
        @update:model-value="emit('update:modelValue', $event)"
        @close="close"
    >
        <div class="space-y-5">
            <!-- Format Selection -->
            <div>
                <label class="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">Format</label>
                <div class="grid grid-cols-3 gap-2">
                    <button
                        type="button"
                        class="flex flex-col items-center justify-center rounded-panel border p-3.5 text-center transition-all"
                        :class="format === 'svg'
                            ? 'border-primary bg-primary-light/60 text-primary-dark ring-2 ring-primary/20 font-semibold'
                            : 'border-border bg-surface text-text hover:bg-background hover:border-primary/40'"
                        @click="format = 'svg'"
                    >
                        <span class="material-icons text-2xl text-primary mb-1">code</span>
                        <span class="text-xs">SVG Vector</span>
                        <span class="text-[10px] text-muted">Scalable vector</span>
                    </button>

                    <button
                        type="button"
                        class="flex flex-col items-center justify-center rounded-panel border p-3.5 text-center transition-all"
                        :class="format === 'png'
                            ? 'border-primary bg-primary-light/60 text-primary-dark ring-2 ring-primary/20 font-semibold'
                            : 'border-border bg-surface text-text hover:bg-background hover:border-primary/40'"
                        @click="format = 'png'"
                    >
                        <span class="material-icons text-2xl text-primary mb-1">image</span>
                        <span class="text-xs">PNG Image</span>
                        <span class="text-[10px] text-muted">Raster graphics</span>
                    </button>

                    <button
                        type="button"
                        class="flex flex-col items-center justify-center rounded-panel border p-3.5 text-center transition-all"
                        :class="format === 'json'
                            ? 'border-primary bg-primary-light/60 text-primary-dark ring-2 ring-primary/20 font-semibold'
                            : 'border-border bg-surface text-text hover:bg-background hover:border-primary/40'"
                        @click="format = 'json'"
                    >
                        <span class="material-icons text-2xl text-primary mb-1">data_object</span>
                        <span class="text-xs">Softani Object</span>
                        <span class="text-[10px] text-muted">.ffobj / .ffproj</span>
                    </button>
                </div>
            </div>

            <!-- Scope Selection (Whole Canvas vs Selected) -->
            <div>
                <label class="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">Export Scope</label>
                <div class="grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        class="flex items-center gap-2 rounded-control border p-2.5 text-left text-xs transition-colors"
                        :class="scope === 'all'
                            ? 'border-primary bg-primary-light text-primary-dark font-medium'
                            : 'border-border bg-surface text-text hover:bg-background'"
                        @click="scope = 'all'"
                    >
                        <span class="material-icons text-base">crop_original</span>
                        <span>Entire Canvas</span>
                    </button>

                    <button
                        type="button"
                        :disabled="!hasSelection"
                        class="flex items-center gap-2 rounded-control border p-2.5 text-left text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        :class="scope === 'selection'
                            ? 'border-primary bg-primary-light text-primary-dark font-medium'
                            : 'border-border bg-surface text-text hover:bg-background'"
                        @click="scope = 'selection'"
                    >
                        <span class="material-icons text-base">filter_center_focus</span>
                        <span>Selected Only ({{ selectedCount }})</span>
                    </button>
                </div>
            </div>

            <!-- Resolution Scale (Only for PNG) -->
            <div v-if="format === 'png'">
                <label class="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">Resolution Multiplier</label>
                <div class="flex items-center gap-2">
                    <button
                        v-for="scale in [1, 2, 3]"
                        :key="scale"
                        type="button"
                        class="flex-1 rounded-control border py-2 text-center text-xs font-medium transition-colors"
                        :class="pngScale === scale
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-surface text-text hover:bg-background'"
                        @click="pngScale = scale"
                    >
                        {{ scale }}x ({{ scale === 1 ? 'Standard' : scale === 2 ? 'Retina' : 'Ultra HD' }})
                    </button>
                </div>
            </div>

            <!-- Quick Clipboard Action -->
            <div class="pt-2 border-t border-border">
                <UiButton mode="outline" class="w-full text-xs" @click="handleCopySvg">
                    <span class="material-icons text-sm">content_copy</span>
                    <span>Copy SVG Code to Clipboard</span>
                </UiButton>
            </div>
        </div>

        <template #footer>
            <UiButton mode="ghost" @click="close">Cancel</UiButton>
            <UiButton mode="primary" @click="handleExport">
                <span class="material-icons text-sm">download</span>
                <span>Export {{ format.toUpperCase() }}</span>
            </UiButton>
        </template>
    </UiModal>
</template>
