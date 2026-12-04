<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'

export interface ToolbarItem {
    name: string
    icon?: string
    shortcut?: string
    disabled?: boolean
    divider?: boolean
    onclick?: () => void
}

export interface ToolbarMenu {
    [itemName: string]: ToolbarItem
}

export interface ToolbarConfig {
    [menuName: string]: ToolbarMenu
}

const props = defineProps<{
    toolbar: ToolbarConfig
}>()

const openMenu = ref<string | null>(null)
const toolbarElement = ref<HTMLElement | null>(null)

function toggleMenu(name: string) {
    openMenu.value = openMenu.value === name ? null : name
}

function executeItem(item: ToolbarItem) {
    if (item.disabled || item.divider) return

    item.onclick?.()
    openMenu.value = null
}

function handleOutsideClick(event: MouseEvent) {
    if (
        toolbarElement.value &&
        !toolbarElement.value.contains(event.target as Node)
    ) {
        openMenu.value = null
    }
}

function handleEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        openMenu.value = null
    }
}

onMounted(() => {
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
})

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', handleOutsideClick)
    document.removeEventListener('keydown', handleEscape)
})
</script>

<template>
    <nav
        ref="toolbarElement"
        class="relative z-50 flex h-10 items-center gap-1 border-b border-border bg-surface px-2"
    >
        <div
            v-for="(items, menuName) in toolbar"
            :key="menuName"
            class="relative"
        >
            <!-- Menu button -->
            <button
                type="button"
                class="rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors"
                :class="openMenu === menuName
                    ? 'bg-secondary text-primary'
                    : 'text-text hover:bg-secondary'"
                @click="toggleMenu(String(menuName))"
            >
                {{ menuName }}
            </button>

            <!-- Dropdown -->
            <div
                v-if="openMenu === menuName"
                class="absolute left-0 top-full z-50 mt-1 min-w-52 overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-lg"
            >
                <template
                    v-for="(item, itemName) in items"
                    :key="itemName"
                >
                    <!-- Divider -->
                    <div
                        v-if="item.divider"
                        class="my-1 border-t border-border"
                    />

                    <!-- Menu item -->
                    <button
                        v-else
                        type="button"
                        class="flex w-full items-center gap-3 px-3 py-2 text-left text-xs transition-colors"
                        :class="item.disabled
                            ? 'cursor-not-allowed opacity-40'
                            : 'text-text hover:bg-secondary'"
                        :disabled="item.disabled"
                        @click="executeItem(item)"
                    >
                        <span
                            v-if="item.icon"
                            class="material-icons text-base text-muted"
                        >
                            {{ item.icon }}
                        </span>

                        <span class="flex-1">
                            {{ item.name }}
                        </span>

                        <span
                            v-if="item.shortcut"
                            class="text-[10px] text-muted"
                        >
                            {{ item.shortcut }}
                        </span>
                    </button>
                </template>
            </div>
        </div>

        <slot />
    </nav>
</template>