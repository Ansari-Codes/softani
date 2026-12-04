<script setup lang="ts">
import UiButton from '@/ui/UiButton.vue'
import UiModal from '@/ui/UiModal.vue'
import type { ParentDeletePolicy } from '../types'

defineProps<{
    modelValue: boolean
    targetNames: string[]
    childrenCount: number
}>()

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
    confirm: [policy: ParentDeletePolicy]
}>()

function close() {
    emit('update:modelValue', false)
}

function choose(policy: ParentDeletePolicy) {
    emit('confirm', policy)
    close()
}
</script>

<template>
    <UiModal
        :model-value="modelValue"
        title="Delete Parent Object?"
        size="sm"
        @update:model-value="emit('update:modelValue', $event)"
        @close="close"
    >
        <div class="space-y-3 text-xs text-text">
            <p class="leading-5">
                <strong>{{ targetNames.join(', ') }}</strong> has
                <strong>{{ childrenCount }}</strong> child {{ childrenCount === 1 ? 'object' : 'objects' }}.
                Choose how descendants should be handled:
            </p>

            <div class="space-y-2 pt-1">
                <button
                    type="button"
                    class="w-full flex items-start gap-2.5 rounded-panel border border-border bg-background p-2.5 text-left transition-colors hover:border-primary hover:bg-secondary/60"
                    @click="choose('promote-children')"
                >
                    <span class="material-icons text-base text-primary mt-0.5">subdirectory_arrow_left</span>
                    <div>
                        <p class="font-semibold text-foreground">Delete Parent Only</p>
                        <p class="text-[11px] text-muted leading-4">
                            Promote child objects up one level (or to root) while preserving their world transforms.
                        </p>
                    </div>
                </button>

                <button
                    type="button"
                    class="w-full flex items-start gap-2.5 rounded-panel border border-danger/30 bg-danger/5 p-2.5 text-left transition-colors hover:border-danger hover:bg-danger/10"
                    @click="choose('cascade')"
                >
                    <span class="material-icons text-base text-danger mt-0.5">delete_sweep</span>
                    <div>
                        <p class="font-semibold text-danger">Delete Parent &amp; All Children</p>
                        <p class="text-[11px] text-muted leading-4">
                            Remove the selected parent along with all nested descendants.
                        </p>
                    </div>
                </button>
            </div>
        </div>

        <template #footer>
            <UiButton mode="ghost" @click="close">Cancel</UiButton>
        </template>
    </UiModal>
</template>
