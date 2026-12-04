<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'

export interface ContextMenuItem {
    id: string
    label?: string
    icon?: string
    shortcut?: string
    danger?: boolean
    disabled?: boolean
    divider?: boolean
}

const props = defineProps<{
    visible: boolean
    x: number
    y: number
    title?: string
    items: ContextMenuItem[]
}>()

const emit = defineEmits<{
    select: [id: string]
    close: []
}>()

const adjustedStyle = computed(() => {
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1200
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800
    const approxWidth = 224
    const approxHeight = Math.min(420, props.items.length * 30 + (props.title ? 32 : 12))

    const left = Math.max(8, Math.min(props.x, winW - approxWidth - 8))
    const top = Math.max(8, Math.min(props.y, winH - approxHeight - 8))

    return {
        left: `${left}px`,
        top: `${top}px`
    }
})

function handleSelect(item: ContextMenuItem) {
    if (item.disabled || item.divider) return
    emit('select', item.id)
    emit('close')
}

function handleGlobalPointerDown() {
    if (props.visible) emit('close')
}

function handleEscape(event: KeyboardEvent) {
    if (props.visible && event.key === 'Escape') {
        emit('close')
    }
}

onMounted(() => {
    document.addEventListener('click', handleGlobalPointerDown)
    document.addEventListener('keydown', handleEscape)
})

onBeforeUnmount(() => {
    document.removeEventListener('click', handleGlobalPointerDown)
    document.removeEventListener('keydown', handleEscape)
})
</script>

<template>
    <Teleport to="body">
        <div
            v-if="visible"
            role="menu"
            class="fixed z-[160] w-56 rounded-panel border border-border bg-surface py-1 text-xs shadow-floating text-text select-none"
            :style="adjustedStyle"
            @click.stop
            @contextmenu.prevent
        >
            <div
                v-if="title"
                class="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted border-b border-border mb-0.5 truncate"
            >
                {{ title }}
            </div>

            <template v-for="(item, idx) in items" :key="item.id || `div-${idx}`">
                <div v-if="item.divider" class="my-1 border-t border-border" />
                <button
                    v-else
                    type="button"
                    role="menuitem"
                    :disabled="item.disabled"
                    class="w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors disabled:opacity-40 disabled:pointer-events-none"
                    :class="item.danger
                        ? 'text-danger hover:bg-danger/10'
                        : 'text-text hover:bg-secondary'"
                    @click="handleSelect(item)"
                >
                    <span
                        v-if="item.icon"
                        class="material-icons text-sm"
                        :class="item.danger ? 'text-danger' : 'text-muted'"
                    >
                        {{ item.icon }}
                    </span>
                    <span class="flex-1 truncate">{{ item.label }}</span>
                    <span
                        v-if="item.shortcut"
                        class="ml-auto text-[10px] font-mono text-muted"
                    >
                        {{ item.shortcut }}
                    </span>
                </button>
            </template>
        </div>
    </Teleport>
</template>
