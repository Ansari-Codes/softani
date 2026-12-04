<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import UiModal from '@/ui/UiModal.vue'
import { ANIMATOR_SHORTCUTS, filterShortcuts } from '@/funcs/shortcuts.fun'

defineProps<{
    modelValue: boolean
}>()

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
}>()

const searchQuery = ref('')

const filtered = computed(() => filterShortcuts(ANIMATOR_SHORTCUTS, searchQuery.value))

const groupedCategories = computed(() => {
    const order = ['Animation', 'General', 'Tools', 'View', 'Hierarchy'] as const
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
        title="Animator Keyboard Shortcuts"
        description="Playback, timeline keyframing, scene editing, and view navigation shortcuts."
        size="lg"
        @update:model-value="emit('update:modelValue', $event)"
        @close="close"
    >
        <div class="space-y-4">
            <div class="flex items-center gap-2 rounded-control border border-border bg-background px-2.5 py-1.5">
                <span class="material-icons text-base text-muted">search</span>
                <input
                    v-model="searchQuery"
                    type="text"
                    placeholder="Filter shortcuts by action, key, or category..."
                    class="w-full bg-transparent text-xs text-text placeholder:text-muted outline-none"
                />
                <button
                    v-if="searchQuery"
                    type="button"
                    class="text-muted hover:text-text"
                    @click="searchQuery = ''"
                >
                    <span class="material-icons text-sm">close</span>
                </button>
            </div>

            <div v-if="groupedCategories.length > 0" class="grid max-h-[58vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
                <section
                    v-for="group in groupedCategories"
                    :key="group.name"
                    class="rounded-panel border border-border bg-background p-3"
                >
                    <h4 class="mb-2 text-[11px] font-semibold uppercase tracking-wider text-primary-dark">
                        {{ group.name }}
                    </h4>
                    <div class="space-y-1.5">
                        <div
                            v-for="item in group.items"
                            :key="`${item.key}-${item.label}`"
                            class="flex items-center justify-between gap-2 text-xs"
                        >
                            <span class="text-text">{{ item.label }}</span>
                            <kbd class="shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                                {{ item.key }}
                            </kbd>
                        </div>
                    </div>
                </section>
            </div>

            <div v-else class="rounded-panel border border-dashed border-border p-6 text-center text-xs text-muted">
                No shortcuts matched "{{ searchQuery }}".
            </div>
        </div>

        <template #footer>
            <UiButton mode="primary" @click="close">Close</UiButton>
        </template>
    </UiModal>
</template>
