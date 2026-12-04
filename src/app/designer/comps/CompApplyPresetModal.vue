<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import UiModal from '@/ui/UiModal.vue'
import type { DesignerObject, DesignerPreset } from '../types'
import {
    buildDefaultPresetMapping,
    checkPresetKindCompatibility,
    validatePresetMapping
} from '@/funcs/preset.fun'

const props = defineProps<{
    modelValue: boolean
    preset: DesignerPreset | null
    allObjects: DesignerObject[]
    selectedObjects: DesignerObject[]
}>()

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
    apply: [presetId: string, mapping: Record<string, string>, options: { applyTransform: boolean; applyStyle: boolean }]
    'insert-new': [presetId: string]
}>()

const mapping = ref<Record<string, string>>({})
const applyTransform = ref(true)
const applyStyle = ref(true)

watch(
    () => [props.modelValue, props.preset?.id],
    ([open]) => {
        if (open && props.preset) {
            const preferredPool = props.selectedObjects.length >= props.preset.elements.length
                ? props.selectedObjects
                : props.allObjects
            mapping.value = buildDefaultPresetMapping(props.preset, preferredPool)
            applyTransform.value = true
            applyStyle.value = true
        }
    },
    { immediate: true }
)

const validation = computed(() => {
    if (!props.preset) return { valid: false, errors: ['No preset selected.'] }
    return validatePresetMapping(props.preset, mapping.value, props.allObjects)
})

function compatibleOptionsForElement(presetKind: DesignerObject['kind']) {
    return props.allObjects.map(obj => ({
        obj,
        compat: checkPresetKindCompatibility(presetKind, obj.kind)
    }))
}

function close() {
    emit('update:modelValue', false)
}

function handleApply() {
    if (!props.preset || !validation.value.valid) return
    emit('apply', props.preset.id, { ...mapping.value }, {
        applyTransform: applyTransform.value,
        applyStyle: applyStyle.value
    })
    close()
}

function handleInsertNew() {
    if (!props.preset) return
    emit('insert-new', props.preset.id)
    close()
}
</script>

<template>
    <UiModal
        :model-value="modelValue"
        :title="preset ? `Apply Preset: ${preset.name}` : 'Apply Preset'"
        description="Map preset items to existing canvas objects or insert a fresh composition copy."
        size="md"
        @update:model-value="emit('update:modelValue', $event)"
        @close="close"
    >
        <div v-if="preset" class="space-y-4 text-xs">
            <!-- Mapping Table -->
            <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
                <div
                    v-for="el in preset.elements"
                    :key="el.slotId"
                    class="flex items-center gap-2 rounded-panel border border-border bg-background p-2"
                >
                    <div class="min-w-0 flex-1">
                        <p class="font-semibold text-text truncate">{{ el.slotName }}</p>
                        <span class="text-[10px] uppercase text-muted">{{ el.kind }}</span>
                    </div>

                    <span class="material-icons text-sm text-muted">arrow_forward</span>

                    <div class="flex-1 min-w-0">
                        <select
                            v-model="mapping[el.slotId]"
                            class="w-full rounded border border-border bg-surface px-2 py-1 text-xs text-text outline-none focus:border-primary"
                        >
                            <option value="">-- Choose Target --</option>
                            <option
                                v-for="opt in compatibleOptionsForElement(el.kind)"
                                :key="opt.obj.id"
                                :value="opt.obj.id"
                                :disabled="opt.compat === 'incompatible'"
                            >
                                {{ opt.obj.name }} ({{ opt.obj.kind }}){{ opt.compat === 'incompatible' ? ' [Incompatible]' : '' }}
                            </option>
                        </select>
                    </div>
                </div>
            </div>

            <!-- Options -->
            <div class="flex items-center gap-4 rounded-panel border border-border bg-background/70 px-3 py-2">
                <label class="flex items-center gap-1.5 cursor-pointer">
                    <input v-model="applyTransform" type="checkbox" class="size-3.5 accent-primary" />
                    <span>Apply Transform &amp; Position</span>
                </label>
                <label class="flex items-center gap-1.5 cursor-pointer">
                    <input v-model="applyStyle" type="checkbox" class="size-3.5 accent-primary" />
                    <span>Apply Fill, Stroke &amp; Style</span>
                </label>
            </div>

            <!-- Validation Errors -->
            <div
                v-if="!validation.valid"
                class="rounded-control border border-warning/40 bg-warning/10 p-2.5 text-[11px] text-text space-y-1"
            >
                <p v-for="(err, idx) in validation.errors" :key="idx">
                    • {{ err }}
                </p>
            </div>
        </div>

        <template #footer>
            <UiButton mode="ghost" @click="close">Cancel</UiButton>
            <UiButton mode="secondary" @click="handleInsertNew">
                <span class="material-icons text-sm">add_box</span>
                <span>Insert as New Objects</span>
            </UiButton>
            <UiButton mode="primary" :disabled="!validation.valid || (!applyTransform && !applyStyle)" @click="handleApply">
                <span class="material-icons text-sm">auto_fix_high</span>
                <span>Apply to Targets</span>
            </UiButton>
        </template>
    </UiModal>
</template>
