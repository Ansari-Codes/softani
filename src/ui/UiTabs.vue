<script setup lang="ts">
export interface TabItem {
    id: string
    label: string
    icon?: string
    badge?: number | string
}

defineProps<{
    modelValue: string
    tabs: TabItem[]
    mini?: boolean
}>()

const emit = defineEmits<{
    'update:modelValue': [value: string]
    change: [value: string]
}>()

function selectTab(id: string) {
    emit('update:modelValue', id)
    emit('change', id)
}
</script>

<template>
    <div
        class="flex items-center rounded-control border border-border bg-background p-1"
        :class="mini ? 'gap-0.5' : 'gap-1'"
        role="tablist"
    >
        <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="modelValue === tab.id"
            class="flex flex-1 items-center justify-center gap-1.5 rounded-control font-medium transition-all duration-150 select-none"
            :class="[
                modelValue === tab.id
                    ? 'bg-surface text-primary-dark shadow-panel border border-border/60'
                    : 'text-muted hover:text-text hover:bg-secondary/60',
                mini ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-xs'
            ]"
            @click="selectTab(tab.id)"
        >
            <span v-if="tab.icon" class="material-icons" :class="mini ? 'text-[15px]' : 'text-[17px]'">
                {{ tab.icon }}
            </span>
            <span>{{ tab.label }}</span>
            <span
                v-if="tab.badge !== undefined"
                class="rounded-full bg-secondary px-1.5 py-0.2 text-[10px] font-semibold text-primary-dark"
            >
                {{ tab.badge }}
            </span>
        </button>
    </div>
</template>
