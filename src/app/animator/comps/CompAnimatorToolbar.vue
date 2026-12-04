<script setup lang="ts">
import type { PathQuality, Tool } from '@/app/designer/types'

withDefaults(defineProps<{
    tool: Tool
    isDrawing: boolean
    freeformQuality: PathQuality
    onionSkinEnabled?: boolean
    autoKey?: boolean
    cameraViewEnabled?: boolean
    zoom?: number
    clipNavigatorVisible?: boolean
    activeClipIndex?: number
    clipCount?: number
}>(), {
    onionSkinEnabled: false,
    autoKey: false,
    cameraViewEnabled: false,
    zoom: 1,
    clipNavigatorVisible: true,
    activeClipIndex: 1,
    clipCount: 1
})

const emit = defineEmits<{
    'tool-change': [tool: Tool]
    'update:freeformQuality': [quality: PathQuality]
    'request-add': []
    'finish-drawing': []
    'cancel-drawing': []
    'toggle-onion-skin': []
    'toggle-auto-key': []
    'toggle-camera-view': []
    'toggle-clip-navigator': []
    'zoom-in': []
    'zoom-out': []
    'reset-zoom': []
    'fit-view': []
}>()

const tools: { id: Tool; name: string; icon: string; shortcut: string }[] = [
    { id: 'select', name: 'Select & Transform', icon: 'near_me', shortcut: 'V' },
    { id: 'pen', name: 'Bézier Vector Pen', icon: 'architecture', shortcut: 'P' },
    { id: 'freeform', name: 'Freeform Brush', icon: 'gesture', shortcut: 'B' },
    { id: 'pan', name: 'Pan Canvas', icon: 'pan_tool', shortcut: 'H' }
]
</script>

<template>
    <div class="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-2.5 select-none">
        <!-- Left: Primary Drawing Tools & Quick Add -->
        <div class="flex items-center gap-1.5 overflow-x-auto">
            <div class="flex items-center rounded-control bg-background p-0.5 border border-border">
                <button
                    v-for="t in tools"
                    :key="t.id"
                    type="button"
                    class="flex h-6 items-center gap-1 rounded px-2 text-xs font-medium transition-colors whitespace-nowrap"
                    :class="tool === t.id
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-muted hover:bg-surface hover:text-text'"
                    :title="`${t.name} (${t.shortcut})`"
                    @click="emit('tool-change', t.id)"
                >
                    <span class="material-icons text-sm">{{ t.icon }}</span>
                    <span class="hidden md:inline">{{ t.name.split(' ')[0] }}</span>
                </button>
            </div>

            <button
                type="button"
                class="flex h-6.5 items-center gap-1 rounded-control bg-primary-light px-2 text-xs font-semibold text-primary-dark transition-colors hover:bg-primary hover:text-white whitespace-nowrap"
                title="Add new layer object to scene (N)"
                @click="emit('request-add')"
            >
                <span class="material-icons text-sm">add_box</span>
                <span>Add</span>
            </button>

            <!-- Freeform Smoothing Selector -->
            <div v-if="tool === 'freeform'" class="flex items-center gap-1 border-l border-border pl-2">
                <span class="text-[10px] font-medium text-muted hidden sm:inline">Smooth:</span>
                <select
                    :value="freeformQuality"
                    class="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] font-medium text-text outline-none focus:border-primary"
                    @change="emit('update:freeformQuality', ($event.target as HTMLSelectElement).value as PathQuality)"
                >
                    <option value="faithful">Detailed</option>
                    <option value="balanced">Balanced</option>
                    <option value="smooth">Silky</option>
                </select>
            </div>

            <!-- Active Drawing Actions -->
            <div v-if="isDrawing" class="flex items-center gap-1 border-l border-border pl-2">
                <button
                    type="button"
                    class="rounded bg-primary px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-primary-dark"
                    @click="emit('finish-drawing')"
                >
                    Finish
                </button>
                <button
                    type="button"
                    class="rounded border border-border px-2 py-0.5 text-[11px] font-medium text-muted hover:text-danger"
                    @click="emit('cancel-drawing')"
                >
                    Cancel
                </button>
            </div>
        </div>

        <!-- Right: Scene Studio Pills & Canvas Zoom -->
        <div class="flex shrink-0 items-center gap-1">
            <button
                type="button"
                class="flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors"
                :class="autoKey
                    ? 'border-danger/60 bg-danger/10 text-danger font-semibold'
                    : 'border-border bg-background text-muted hover:text-text'"
                title="Auto-Key: automatically record keyframes on canvas change"
                @click="emit('toggle-auto-key')"
            >
                <span class="size-1.5 rounded-full" :class="autoKey ? 'bg-danger' : 'bg-muted/60'" />
                <span class="hidden sm:inline">Auto-Key</span>
            </button>

            <button
                type="button"
                class="flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors"
                :class="onionSkinEnabled
                    ? 'border-primary bg-primary-light/80 text-primary-dark font-semibold'
                    : 'border-border bg-background text-muted hover:text-text'"
                title="Onion Skinning: show adjacent frames"
                @click="emit('toggle-onion-skin')"
            >
                <span class="material-icons text-xs">filter_none</span>
                <span class="hidden sm:inline">Onion</span>
            </button>

            <button
                type="button"
                class="flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors"
                :class="cameraViewEnabled
                    ? 'border-primary bg-primary text-white font-semibold'
                    : 'border-border bg-background text-muted hover:text-text'"
                title="Camera Framing View"
                @click="emit('toggle-camera-view')"
            >
                <span class="material-icons text-xs">videocam</span>
                <span class="hidden lg:inline">Camera</span>
            </button>

            <span class="hidden sm:inline h-4 border-l border-border mx-0.5" />

            <!-- Clip Sequence Visibility Pill -->
            <button
                type="button"
                class="flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors"
                :class="clipNavigatorVisible
                    ? 'border-primary/50 bg-secondary text-primary-dark'
                    : 'border-border bg-background text-muted hover:text-text'"
                title="Show/Hide Clip Sequence Strip (C)"
                @click="emit('toggle-clip-navigator')"
            >
                <span class="material-icons text-xs">view_carousel</span>
                <span class="font-mono text-[10px]">{{ activeClipIndex }}/{{ clipCount }}</span>
            </button>

            <!-- Compact Zoom Controls -->
            <div class="hidden md:flex items-center rounded border border-border bg-background px-0.5 h-6">
                <button
                    type="button"
                    class="flex size-5 items-center justify-center rounded text-muted hover:text-text"
                    title="Zoom Out (Ctrl+-)"
                    @click="emit('zoom-out')"
                >
                    <span class="material-icons text-xs">remove</span>
                </button>
                <button
                    type="button"
                    class="min-w-9 px-1 text-center font-mono text-[10px] font-semibold text-text hover:text-primary"
                    title="Reset Zoom (100%)"
                    @click="emit('reset-zoom')"
                >
                    {{ Math.round(zoom * 100) }}%
                </button>
                <button
                    type="button"
                    class="flex size-5 items-center justify-center rounded text-muted hover:text-text"
                    title="Zoom In (Ctrl++)"
                    @click="emit('zoom-in')"
                >
                    <span class="material-icons text-xs">add</span>
                </button>
                <button
                    type="button"
                    class="flex size-5 items-center justify-center rounded text-muted hover:text-primary border-l border-border ml-0.5"
                    title="Fit Scene (F)"
                    @click="emit('fit-view')"
                >
                    <span class="material-icons text-xs">fit_screen</span>
                </button>
            </div>
        </div>
    </div>
</template>
