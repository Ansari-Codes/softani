<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { THEME_SWATCHES, formatHexColor } from '@/funcs/colors.fun'

const props = withDefaults(defineProps<{
    modelValue?: string
    label?: string
    mini?: boolean
    disabled?: boolean
}>(), {
    modelValue: '#59AFFF',
    label: '',
    mini: false,
    disabled: false
})

const emit = defineEmits<{
    'update:modelValue': [value: string]
    change: [value: string]
}>()

const isOpen = ref(false)
const popoverRef = ref<HTMLElement | null>(null)

function selectColor(color: string) {
    const formatted = formatHexColor(color)
    emit('update:modelValue', formatted)
    emit('change', formatted)
}

function handleNativeInput(event: Event) {
    const value = (event.target as HTMLInputElement).value
    selectColor(value)
}

function handleTextInput(event: Event) {
    const value = (event.target as HTMLInputElement).value
    selectColor(value)
}

function handleClickOutside(event: MouseEvent) {
    if (popoverRef.value && !popoverRef.value.contains(event.target as Node)) {
        isOpen.value = false
    }
}

onMounted(() => {
    document.addEventListener('mousedown', handleClickOutside)
})

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', handleClickOutside)
})
</script>

<template>
    <div ref="popoverRef" class="relative flex flex-col gap-1.5 w-full">
        <label v-if="label && !mini" class="text-xs font-medium text-text">
            {{ label }}
        </label>

        <div class="flex items-center gap-2">
            <!-- Color Trigger Swatch -->
            <button
                type="button"
                :disabled="disabled"
                class="group relative flex size-8 shrink-0 items-center justify-center rounded-control border border-border-strong bg-surface transition-all duration-150 hover:border-primary disabled:opacity-50"
                :style="{ backgroundColor: modelValue }"
                title="Choose color"
                @click="isOpen = !isOpen"
            >
                <span class="sr-only">Choose color</span>
                <span
                    class="material-icons text-xs text-white opacity-0 drop-shadow-sm transition-opacity group-hover:opacity-100"
                >
                    colorize
                </span>
            </button>

            <!-- Hex input -->
            <div class="flex min-w-0 flex-1 items-center rounded-control border border-border-strong bg-surface px-2.5 py-1.5 text-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                <span class="text-subtle select-none mr-1">#</span>
                <input
                    type="text"
                    :value="modelValue.replace(/^#/, '')"
                    :disabled="disabled"
                    maxlength="6"
                    class="w-full bg-transparent outline-none font-mono text-xs uppercase text-text placeholder:text-subtle"
                    @change="handleTextInput"
                />
            </div>

            <!-- Native Native Color Picker Hidden Input trigger -->
            <label
                class="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-strong bg-surface text-muted hover:bg-secondary hover:text-text"
                title="System color picker"
            >
                <span class="material-icons text-base">palette</span>
                <input
                    type="color"
                    :value="modelValue"
                    :disabled="disabled"
                    class="sr-only"
                    @input="handleNativeInput"
                />
            </label>
        </div>

        <!-- Swatch Dropdown Popover -->
        <div
            v-if="isOpen"
            class="absolute left-0 top-full z-50 mt-1.5 w-60 rounded-panel border border-border bg-surface p-3 shadow-floating"
        >
            <div class="mb-2 flex items-center justify-between">
                <span class="text-[11px] font-semibold uppercase tracking-wider text-muted">Palette Swatches</span>
                <button
                    type="button"
                    class="rounded p-0.5 text-muted hover:bg-secondary"
                    @click="isOpen = false"
                >
                    <span class="material-icons text-sm">close</span>
                </button>
            </div>

            <div class="grid grid-cols-6 gap-1.5">
                <button
                    v-for="swatch in THEME_SWATCHES"
                    :key="swatch.color"
                    type="button"
                    class="group relative size-7 rounded-md border border-border-strong transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-primary"
                    :style="{ backgroundColor: swatch.color }"
                    :title="`${swatch.name} (${swatch.color})`"
                    @click="selectColor(swatch.color)"
                >
                    <span
                        v-if="formatHexColor(modelValue) === formatHexColor(swatch.color)"
                        class="material-icons absolute inset-0 flex items-center justify-center text-xs text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]"
                    >
                        check
                    </span>
                </button>
            </div>
        </div>
    </div>
</template>
