<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import UiModal from '@/ui/UiModal.vue'
import { DESIGNER_SHORTCUTS, filterShortcuts } from '@/funcs/shortcuts.fun'

defineProps<{ modelValue: boolean }>()

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
}>()

const searchQuery = ref('')

const filtered = computed(() => filterShortcuts(DESIGNER_SHORTCUTS, searchQuery.value))

const groupedCategories = computed(() => {
    const order = ['Tools', 'Hierarchy', 'General', 'View'] as const
    return order
        .map(cat => ({
            name: cat,
            items: filtered.value.filter(s => s.category === cat)
        }))
        .filter(g => g.items.length > 0)
})

function close() {
    emit('update:modelValue', false)
}
</script>

<template>
    <UiModal
        :model-value="modelValue"
        title="Designer Keyboard Shortcuts"
        description="Search shortcuts for tools, hierarchy, selection, and view controls."
        size="md"
        @update:model-value="emit('update:modelValue', $event)"
        @close="close"
    >
        <div class="space-y-4">
            <div class="flex items-center gap-2 rounded-control border border-border bg-background px-2.5 py-1.5 text-xs">
                <span class="material-icons text-sm text-muted">search</span>
                <input
                    v-model="searchQuery"
                    type="text"
                    placeholder="Filter shortcuts (e.g. parent, zoom, pen)..."
                    class="w-full min-w-0 bg-transparent text-text outline-none placeholder:text-subtle"
                />
            </div>

            <div v-if="groupedCategories.length === 0" class="py-6 text-center text-xs text-muted">
                No shortcuts match "{{ searchQuery }}".
            </div>

            <div v-for="group in groupedCategories" :key="group.name">
                <h4 class="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary-dark">{{ group.name }}</h4>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    <div
                        v-for="sc in group.items"
                        :key="sc.key"
                        class="flex items-center justify-between rounded-control border border-border bg-background px-2.5 py-1.5"
                    >
                        <span class="text-text truncate pr-2">{{ sc.label }}</span>
                        <kbd class="shrink-0 rounded border border-border-strong bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-2xs">
                            {{ sc.key }}
                        </kbd>
                    </div>
                </div>
            </div>
        </div>

        <template #footer>
            <UiButton mode="primary" @click="close">Done</UiButton>
        </template>
    </UiModal>
</template>
