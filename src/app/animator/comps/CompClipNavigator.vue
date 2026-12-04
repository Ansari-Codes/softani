<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AnimationClip, ProjectAsset } from '@/app/animator/types'
import { computeClipDurationSeconds, computeSequenceTiming } from '@/funcs/scene.fun'
import CompClipThumbnail from './CompClipThumbnail.vue'
import CompContextMenu, { type ContextMenuItem } from '@/comps/CompContextMenu.vue'

const props = withDefaults(defineProps<{
    clips: AnimationClip[]
    activeClipId: string | null
    assets: Record<string, ProjectAsset>
    currentFrame: number
    isSequencePlaying: boolean
    compact?: boolean
}>(), {
    compact: false
})

const emit = defineEmits<{
    'select-clip': [clipId: string]
    'add-clip': []
    'duplicate-clip': [clipId: string]
    'rename-clip': [clipId: string, name: string]
    'delete-clip': [clipId: string]
    'reorder-clip': [sourceClipId: string, targetClipId: string, position: 'before' | 'after']
    'move-clip-step': [clipId: string, delta: -1 | 1]
    'open-clip-properties': [clipId: string]
    'toggle-sequence-play': []
    'toggle-compact': []
}>()

const renamingClipId = ref<string | null>(null)
const renameDraft = ref('')

// Drag-and-drop reordering state
const draggedClipId = ref<string | null>(null)
const dropTarget = ref<{ clipId: string; position: 'before' | 'after' } | null>(null)

// Right-click context menu
const contextMenu = ref<{
    visible: boolean
    x: number
    y: number
    clipId: string | null
}>({
    visible: false,
    x: 0,
    y: 0,
    clipId: null
})

const sequenceSummary = computed(() => {
    const timing = computeSequenceTiming(props.clips)
    return {
        count: props.clips.length,
        durationSec: Math.round(timing.totalDurationSec * 10) / 10,
        totalFrames: timing.totalFrames
    }
})

function formatClipDuration(clip: AnimationClip): string {
    const secs = computeClipDurationSeconds(clip)
    return `${secs.toFixed(1)}s`
}

function beginRename(clip: AnimationClip) {
    renamingClipId.value = clip.id
    renameDraft.value = clip.name
}

function commitRename(clip: AnimationClip) {
    if (renamingClipId.value !== clip.id) return
    const cleaned = renameDraft.value.trim()
    if (cleaned && cleaned !== clip.name) {
        emit('rename-clip', clip.id, cleaned)
    }
    renamingClipId.value = null
}

function cancelRename() {
    renamingClipId.value = null
}

function handleDragStart(event: DragEvent, clip: AnimationClip) {
    if (renamingClipId.value === clip.id) {
        event.preventDefault()
        return
    }
    draggedClipId.value = clip.id
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', clip.id)
    }
}

function handleDragOver(event: DragEvent, targetClip: AnimationClip) {
    if (!draggedClipId.value || draggedClipId.value === targetClip.id) {
        dropTarget.value = null
        return
    }
    event.preventDefault()
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
    }

    const card = event.currentTarget as HTMLElement
    const rect = card.getBoundingClientRect()
    const midX = rect.left + rect.width / 2
    const position: 'before' | 'after' = event.clientX < midX ? 'before' : 'after'
    dropTarget.value = { clipId: targetClip.id, position }
}

function handleDrop(event: DragEvent, targetClip: AnimationClip) {
    event.preventDefault()
    const sourceId = draggedClipId.value || event.dataTransfer?.getData('text/plain') || null
    const position = dropTarget.value?.clipId === targetClip.id
        ? dropTarget.value.position
        : 'after'

    if (sourceId && sourceId !== targetClip.id) {
        emit('reorder-clip', sourceId, targetClip.id, position)
    }
    clearDragState()
}

function clearDragState() {
    draggedClipId.value = null
    dropTarget.value = null
}

function openClipContextMenu(event: MouseEvent, clip: AnimationClip) {
    emit('select-clip', clip.id)
    contextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        clipId: clip.id
    }
}

const contextMenuItems = computed<ContextMenuItem[]>(() => {
    const clipId = contextMenu.value.clipId
    if (!clipId) return []
    const idx = props.clips.findIndex(c => c.id === clipId)
    return [
        { id: 'rename', label: 'Rename Clip', icon: 'edit' },
        { id: 'duplicate', label: 'Duplicate Clip', icon: 'content_copy' },
        { id: 'props', label: 'Scene Properties', icon: 'tune' },
        { id: 'div-order', divider: true },
        { id: 'move-earlier', label: 'Move Earlier', icon: 'chevron_left', disabled: idx <= 0 },
        { id: 'move-later', label: 'Move Later', icon: 'chevron_right', disabled: idx === -1 || idx >= props.clips.length - 1 },
        { id: 'div-del', divider: true },
        {
            id: 'delete',
            label: props.clips.length <= 1 ? 'Reset Clip to Blank' : 'Delete Clip',
            icon: 'delete_outline',
            danger: true
        }
    ]
})

function handleContextMenuSelect(actionId: string) {
    const clipId = contextMenu.value.clipId
    contextMenu.value.visible = false
    if (!clipId) return
    const clip = props.clips.find(c => c.id === clipId)
    if (!clip) return

    if (actionId === 'rename') beginRename(clip)
    else if (actionId === 'duplicate') emit('duplicate-clip', clipId)
    else if (actionId === 'props') emit('open-clip-properties', clipId)
    else if (actionId === 'move-earlier') emit('move-clip-step', clipId, -1)
    else if (actionId === 'move-later') emit('move-clip-step', clipId, 1)
    else if (actionId === 'delete') emit('delete-clip', clipId)
}
</script>

<template>
    <!-- Compact Pill Bar Mode (Ultra-Slim 28px Bar) -->
    <section
        v-if="compact"
        aria-label="Clip Sequence Navigator"
        class="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-2.5 select-none text-xs"
    >
        <div class="flex min-w-0 items-center gap-1.5 overflow-x-auto">
            <button
                type="button"
                class="flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors"
                :class="isSequencePlaying
                    ? 'bg-primary text-white'
                    : 'bg-secondary text-primary-dark hover:bg-primary-light'"
                title="Play entire clip sequence"
                @click="emit('toggle-sequence-play')"
            >
                <span class="material-icons text-xs">{{ isSequencePlaying ? 'pause_circle' : 'playlist_play' }}</span>
                <span>{{ isSequencePlaying ? 'Pause' : 'Play All' }}</span>
            </button>

            <span class="shrink-0 font-mono text-[10px] text-muted">
                {{ sequenceSummary.count }} {{ sequenceSummary.count === 1 ? 'clip' : 'clips' }} · {{ sequenceSummary.durationSec }}s
            </span>

            <span class="h-3.5 border-l border-border mx-0.5 shrink-0" />

            <button
                v-for="(clip, index) in clips"
                :key="clip.id"
                type="button"
                class="flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] transition-colors"
                :class="clip.id === activeClipId
                    ? 'bg-primary text-white font-semibold'
                    : 'bg-background text-text border border-border hover:border-primary/50'"
                @click="emit('select-clip', clip.id)"
                @contextmenu.prevent="openClipContextMenu($event, clip)"
            >
                <span class="font-mono text-[10px] opacity-80">{{ index + 1 }}.</span>
                <span class="max-w-28 truncate">{{ clip.name }}</span>
            </button>
        </div>

        <div class="flex shrink-0 items-center gap-1">
            <button
                type="button"
                class="flex items-center gap-0.5 rounded px-2 py-0.5 text-[11px] font-medium text-primary-dark hover:bg-secondary"
                title="Add Clip"
                @click="emit('add-clip')"
            >
                <span class="material-icons text-xs">add</span>
                <span>Clip</span>
            </button>
            <button
                type="button"
                class="flex size-5 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                title="Expand clip thumbnail strip"
                @click="emit('toggle-compact')"
            >
                <span class="material-icons text-sm">expand_more</span>
            </button>
        </div>

        <CompContextMenu
            :visible="contextMenu.visible"
            :x="contextMenu.x"
            :y="contextMenu.y"
            title="Clip Options"
            :items="contextMenuItems"
            @select="handleContextMenuSelect"
            @close="contextMenu.visible = false"
        />
    </section>

    <!-- Standard Compact Thumbnail Strip Mode (56px instead of 80px) -->
    <section
        v-else
        aria-label="Clip Sequence Navigator"
        class="flex h-15 shrink-0 items-center gap-2 border-b border-border bg-surface px-2.5 select-none"
    >
        <!-- Left Sequence Controls -->
        <div class="flex shrink-0 items-center gap-1.5 border-r border-border pr-2.5">
            <button
                type="button"
                class="flex items-center gap-1 rounded-control px-2 py-1 text-[11px] font-semibold transition-colors"
                :class="isSequencePlaying
                    ? 'bg-primary text-white shadow-panel'
                    : 'bg-secondary text-primary-dark hover:bg-primary-light'"
                title="Play entire clip sequence in order"
                @click="emit('toggle-sequence-play')"
            >
                <span class="material-icons text-sm">{{ isSequencePlaying ? 'pause_circle' : 'playlist_play' }}</span>
                <span class="hidden lg:inline">{{ isSequencePlaying ? 'Pause' : 'Play All' }}</span>
            </button>

            <div class="hidden xl:flex flex-col leading-tight">
                <span class="text-[9px] font-semibold uppercase tracking-wider text-muted">Sequence</span>
                <span class="font-mono text-[10px] text-text">
                    {{ sequenceSummary.count }} · {{ sequenceSummary.durationSec }}s
                </span>
            </div>
        </div>

        <!-- Horizontally Scrollable Clip Strip -->
        <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
            <div
                v-for="(clip, index) in clips"
                :key="clip.id"
                :draggable="renamingClipId !== clip.id"
                class="group relative flex shrink-0 items-center gap-2 rounded-control border p-1 transition-all cursor-pointer"
                :class="[
                    clip.id === activeClipId
                        ? 'border-primary bg-primary-light/55 shadow-panel ring-1 ring-primary/30'
                        : 'border-border bg-background hover:border-primary/50 hover:bg-secondary/50',
                    draggedClipId === clip.id ? 'opacity-45' : ''
                ]"
                @click="emit('select-clip', clip.id)"
                @dblclick.stop="beginRename(clip)"
                @contextmenu.prevent="openClipContextMenu($event, clip)"
                @dragstart="handleDragStart($event, clip)"
                @dragover="handleDragOver($event, clip)"
                @drop="handleDrop($event, clip)"
                @dragend="clearDragState"
            >
                <div
                    v-if="dropTarget?.clipId === clip.id && dropTarget.position === 'before'"
                    class="pointer-events-none absolute -left-1.5 top-1 bottom-1 w-1 rounded-full bg-primary"
                />
                <div
                    v-if="dropTarget?.clipId === clip.id && dropTarget.position === 'after'"
                    class="pointer-events-none absolute -right-1.5 top-1 bottom-1 w-1 rounded-full bg-primary"
                />

                <div class="relative shrink-0 h-10 w-16 overflow-hidden rounded [&>div]:!h-10 [&>div]:!w-16">
                    <CompClipThumbnail
                        :clip="clip"
                        :assets="assets"
                        :preview-frame="clip.id === activeClipId ? currentFrame : clip.scene.animation.startFrame"
                    />
                    <span
                        class="absolute left-0.5 top-0.5 rounded px-1 font-mono text-[9px] font-bold leading-tight shadow-2xs"
                        :class="clip.id === activeClipId ? 'bg-primary text-white' : 'bg-surface/90 text-text'"
                    >
                        {{ index + 1 }}
                    </span>
                </div>

                <div class="flex w-24 min-w-0 flex-col justify-between gap-0.5">
                    <input
                        v-if="renamingClipId === clip.id"
                        v-model="renameDraft"
                        autofocus
                        class="w-full rounded border border-primary bg-surface px-1 py-0.5 text-[11px] font-medium text-text outline-none"
                        @click.stop
                        @mousedown.stop
                        @keydown.enter.prevent="commitRename(clip)"
                        @keydown.esc.prevent="cancelRename"
                        @blur="commitRename(clip)"
                    />
                    <span
                        v-else
                        class="truncate text-[11px] font-semibold"
                        :class="clip.id === activeClipId ? 'text-primary-dark' : 'text-text'"
                        :title="`${clip.name} (Right-click for options)`"
                    >
                        {{ clip.name }}
                    </span>

                    <div class="flex items-center justify-between text-[10px] text-muted font-mono">
                        <span>{{ clip.durationFrames }}f · {{ formatClipDuration(clip) }}</span>
                    </div>
                </div>

                <div
                    class="flex flex-col gap-0.5 transition-opacity"
                    :class="clip.id === activeClipId ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'"
                    @click.stop
                    @mousedown.stop
                >
                    <button
                        type="button"
                        class="flex size-4.5 items-center justify-center rounded text-muted hover:bg-surface hover:text-primary"
                        title="Duplicate Clip"
                        @click="emit('duplicate-clip', clip.id)"
                    >
                        <span class="material-icons text-[12px]">content_copy</span>
                    </button>
                    <button
                        type="button"
                        class="flex size-4.5 items-center justify-center rounded text-muted hover:bg-danger/10 hover:text-danger"
                        :title="clips.length <= 1 ? 'Reset clip to blank scene' : 'Delete Clip'"
                        @click="emit('delete-clip', clip.id)"
                    >
                        <span class="material-icons text-[12px]">delete_outline</span>
                    </button>
                </div>
            </div>
        </div>

        <!-- Add Clip & Compact Toggle -->
        <div class="flex shrink-0 items-center gap-1">
            <button
                type="button"
                class="flex items-center gap-1 rounded-control border border-dashed border-primary/60 bg-secondary/70 px-2.5 py-1.5 text-xs font-semibold text-primary-dark transition-colors hover:border-primary hover:bg-primary-light"
                title="Add a new scene clip"
                @click="emit('add-clip')"
            >
                <span class="material-icons text-sm">add</span>
                <span class="hidden sm:inline">Clip</span>
            </button>
            <button
                type="button"
                class="flex size-7 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                title="Collapse clip strip to compact bar"
                @click="emit('toggle-compact')"
            >
                <span class="material-icons text-base">expand_less</span>
            </button>
        </div>

        <CompContextMenu
            :visible="contextMenu.visible"
            :x="contextMenu.x"
            :y="contextMenu.y"
            title="Clip Options"
            :items="contextMenuItems"
            @select="handleContextMenuSelect"
            @close="contextMenu.visible = false"
        />
    </section>
</template>
