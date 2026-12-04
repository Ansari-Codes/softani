<script setup lang="ts">
import type { PathQuality, Tool } from '../types'

defineProps<{
    tool: Tool
    isDrawing: boolean
    freeformQuality?: PathQuality
}>()

const emit = defineEmits<{
    'tool-change': [tool: Tool]
    'request-add': []
    'finish-drawing': []
    'cancel-drawing': []
    'update:freeformQuality': [quality: PathQuality]
}>()

interface ToolItem {
    id: Tool
    label: string
    icon: string
    shortcut?: string
}

const mainTools: ToolItem[] = [
    { id: 'select', label: 'Select / Move', icon: 'near_me', shortcut: 'V' },
    { id: 'pointer', label: 'Direct Anchor Edit', icon: 'edit_location_alt', shortcut: 'A' },
    { id: 'rect', label: 'Rectangle', icon: 'crop_square', shortcut: 'R' },
    { id: 'ellipse', label: 'Ellipse', icon: 'circle', shortcut: 'O' },
    { id: 'polygon', label: 'Polygon', icon: 'hexagon' },
    { id: 'star', label: 'Star', icon: 'star_outline' },
    { id: 'line', label: 'Line Segment', icon: 'horizontal_rule', shortcut: 'L' },
    { id: 'curve', label: 'Smooth Curve', icon: 'show_chart' },
    { id: 'pen', label: 'Bézier Pen', icon: 'gesture', shortcut: 'P' },
    { id: 'freeform', label: 'Freeform Draw', icon: 'brush', shortcut: 'B' },
    { id: 'text', label: 'Text', icon: 'title', shortcut: 'T' },
    { id: 'pan', label: 'Hand / Pan', icon: 'pan_tool', shortcut: 'H' }
]
</script>

<template>
    <div class="flex h-11 shrink-0 items-center justify-between border-b border-border bg-surface px-3 select-none">
        <!-- Tools List -->
        <div class="flex items-center gap-1 overflow-x-auto py-1">
            <button
                v-for="item in mainTools"
                :key="item.id"
                type="button"
                class="group relative flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-xs font-medium transition-all duration-150"
                :class="[
                    tool === item.id
                        ? 'bg-primary text-white shadow-panel'
                        : 'text-text hover:bg-secondary hover:text-foreground'
                ]"
                :title="item.shortcut ? `${item.label} (${item.shortcut})` : item.label"
                :aria-pressed="tool === item.id"
                @click="emit('tool-change', item.id)"
            >
                <span class="material-icons text-base">{{ item.icon }}</span>
                <span class="hidden md:inline text-[11px]">{{ item.label }}</span>
                <span
                    v-if="item.shortcut"
                    class="hidden lg:inline text-[9px] opacity-75 font-mono"
                    :class="tool === item.id ? 'text-white' : 'text-muted'"
                >
                    {{ item.shortcut }}
                </span>
            </button>

            <!-- Freeform Quality Selector when Freeform or Pen is active -->
            <div
                v-if="tool === 'freeform'"
                class="ml-2 hidden sm:flex items-center gap-1 rounded-control bg-background border border-border p-0.5 text-xs"
            >
                <span class="px-1.5 text-[10px] text-muted font-medium uppercase">Quality:</span>
                <button
                    v-for="q in (['precise', 'balanced', 'simplified'] as PathQuality[])"
                    :key="q"
                    type="button"
                    class="rounded px-2 py-0.5 text-[10px] capitalize transition-colors"
                    :class="(freeformQuality || 'balanced') === q
                        ? 'bg-primary text-white font-medium'
                        : 'text-muted hover:text-text'"
                    @click="emit('update:freeformQuality', q)"
                >
                    {{ q }}
                </button>
            </div>

            <!-- Active Drawing Mode Actions (when custom polygon / pen is active) -->
            <div v-if="isDrawing" class="ml-2 flex items-center gap-1 rounded-control bg-secondary p-0.5 border border-primary/40">
                <button
                    type="button"
                    class="flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-primary-dark hover:bg-primary hover:text-white transition-colors"
                    @click="emit('finish-drawing')"
                >
                    <span class="material-icons text-sm">done</span>
                    <span>Finish</span>
                </button>
                <button
                    type="button"
                    class="rounded p-1 text-muted hover:bg-white hover:text-danger transition-colors"
                    title="Cancel drawing"
                    @click="emit('cancel-drawing')"
                >
                    <span class="material-icons text-sm">close</span>
                </button>
            </div>
        </div>

        <!-- Right Tool Palette Action -->
        <div class="flex items-center gap-1">
            <button
                type="button"
                class="flex items-center gap-1.5 rounded-control border border-border bg-background px-2.5 py-1 text-xs font-medium text-text transition-colors hover:border-primary hover:bg-secondary hover:text-primary-dark"
                @click="emit('request-add')"
            >
                <span class="material-icons text-base text-primary">add_circle_outline</span>
                <span class="hidden sm:inline">Add Object...</span>
            </button>
        </div>
    </div>
</template>
