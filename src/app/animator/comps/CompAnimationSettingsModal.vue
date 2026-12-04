<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AnimationSettings } from '@/app/animator/types'
import UiModal from '@/ui/UiModal.vue'
import UiButton from '@/ui/UiButton.vue'

const props = defineProps<{
    open: boolean
    settings: AnimationSettings
}>()

const emit = defineEmits<{
    close: []
    save: [updated: AnimationSettings]
}>()

const localFps = ref(props.settings.fps)
const localStart = ref(props.settings.startFrame)
const localEnd = ref(props.settings.endFrame)
const localLoop = ref(props.settings.loop)

watch(() => props.settings, s => {
    localFps.value = s.fps
    localStart.value = s.startFrame
    localEnd.value = s.endFrame
    localLoop.value = s.loop
}, { deep: true })

const durationSeconds = computed(() => {
    const frames = Math.max(1, localEnd.value - localStart.value + 1)
    return Math.round((frames / localFps.value) * 100) / 100
})

function handleSave() {
    emit('save', {
        fps: localFps.value,
        startFrame: Math.min(localStart.value, localEnd.value),
        endFrame: Math.max(localStart.value, localEnd.value),
        totalFrames: Math.max(localStart.value, localEnd.value),
        loop: localLoop.value
    })
    emit('close')
}
</script>

<template>
    <UiModal :model-value="open" title="Animation Settings" @close="emit('close')">
        <div class="space-y-4 text-xs select-none">
            <!-- Frame Rate (FPS) -->
            <div>
                <label class="font-semibold text-text">Frame Rate (FPS)</label>
                <p class="text-[11px] text-muted mb-2">Controls playback speed and video frame rate.</p>
                <div class="grid grid-cols-4 gap-2">
                    <button
                        v-for="fpsVal in [12, 24, 30, 60]"
                        :key="fpsVal"
                        type="button"
                        class="rounded-control border py-2 text-center font-medium transition-colors"
                        :class="localFps === fpsVal
                            ? 'border-primary bg-primary text-white shadow-xs'
                            : 'border-border bg-background text-text hover:bg-secondary'"
                        @click="localFps = fpsVal"
                    >
                        {{ fpsVal }} FPS
                    </button>
                </div>
            </div>

            <!-- Frame Range -->
            <div class="grid grid-cols-2 gap-3 pt-2">
                <div>
                    <label class="font-semibold text-text">Start Frame</label>
                    <input
                        v-model.number="localStart"
                        type="number"
                        min="0"
                        class="mt-1 w-full rounded border border-border bg-background px-3 py-1.5 font-mono text-xs text-text outline-none focus:border-primary"
                    />
                </div>
                <div>
                    <label class="font-semibold text-text">End Frame</label>
                    <input
                        v-model.number="localEnd"
                        type="number"
                        min="1"
                        class="mt-1 w-full rounded border border-border bg-background px-3 py-1.5 font-mono text-xs text-text outline-none focus:border-primary"
                    />
                </div>
            </div>

            <!-- Looping Toggle -->
            <div class="flex items-center justify-between rounded-control border border-border bg-background p-3">
                <div>
                    <p class="font-semibold text-text">Loop Playback</p>
                    <p class="text-[11px] text-muted">Automatically restart from start frame when reaching end</p>
                </div>
                <input
                    v-model="localLoop"
                    type="checkbox"
                    class="size-4 accent-primary cursor-pointer"
                />
            </div>

            <!-- Summary -->
            <div class="rounded-control bg-secondary p-3 text-muted flex items-center justify-between">
                <span>Calculated Duration:</span>
                <span class="font-mono font-semibold text-primary-dark">{{ durationSeconds }} seconds ({{ localEnd - localStart + 1 }} frames)</span>
            </div>

            <!-- Actions -->
            <div class="mt-4 flex justify-end gap-2 pt-2">
                <UiButton mode="secondary" @click="emit('close')">Cancel</UiButton>
                <UiButton mode="primary" @click="handleSave">Apply Settings</UiButton>
            </div>
        </div>
    </UiModal>
</template>
