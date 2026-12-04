<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import type { AnimatorUIPreferences } from '@/app/animator/types'

export interface MenuEntry {
    id: string
    label?: string
    icon?: string
    shortcut?: string
    disabled?: boolean
    checked?: boolean
    danger?: boolean
    divider?: boolean
}

export interface TopMenuDefinition {
    id: 'file' | 'edit' | 'view' | 'object' | 'animation' | 'scene' | 'help'
    label: string
    items: MenuEntry[]
}

const props = defineProps<{
    projectName: string
    activeClipName?: string
    canUndo: boolean
    canRedo: boolean
    hasSelection: boolean
    canParentSelection: boolean
    canUnparentSelection: boolean
    canDeleteClip: boolean
    hasClipboardPose: boolean
    hasSelectedKeyframe: boolean
    isPlaying: boolean
    isSequencePlaying: boolean
    onionSkinEnabled: boolean
    autoKey: boolean
    cameraViewEnabled: boolean
    currentFrame: number
    totalFrames: number
    fps: number
    uiPrefs: AnimatorUIPreferences
    notice?: string
}>()

const emit = defineEmits<{
    'update:projectName': [value: string]
    action: [actionId: string]
    'switch-mode': [mode: 'welcome' | 'designer' | 'animator']
}>()

const openMenuId = ref<TopMenuDefinition['id'] | null>(null)
const menuRootRef = ref<HTMLElement | null>(null)

const menus = computed<TopMenuDefinition[]>(() => [
    {
        id: 'file',
        label: 'File',
        items: [
            { id: 'file:new', label: 'New Project', icon: 'note_add', shortcut: 'Ctrl+N' },
            { id: 'file:open', label: 'Open Archive...', icon: 'folder_open', shortcut: 'Ctrl+O' },
            { id: 'file:save', label: 'Save Archive (.ffanim)', icon: 'save', shortcut: 'Ctrl+S' },
            { id: 'd1', divider: true },
            { id: 'file:import-svg', label: 'Import SVG...', icon: 'upload_file' },
            { id: 'file:import-image', label: 'Import Image...', icon: 'image' },
            { id: 'file:import-ffobj', label: 'Import Object (.ffobj)...', icon: 'inventory_2' },
            { id: 'd2', divider: true },
            { id: 'file:export', label: 'Export Video / PNG...', icon: 'movie', shortcut: 'Ctrl+E' },
            { id: 'file:settings', label: 'Project & Scene Settings...', icon: 'tune' },
            { id: 'd3', divider: true },
            { id: 'file:welcome', label: 'Back to Start Screen', icon: 'home' }
        ]
    },
    {
        id: 'edit',
        label: 'Edit',
        items: [
            { id: 'edit:undo', label: 'Undo', icon: 'undo', shortcut: 'Ctrl+Z', disabled: !props.canUndo },
            { id: 'edit:redo', label: 'Redo', icon: 'redo', shortcut: 'Ctrl+Y', disabled: !props.canRedo },
            { id: 'd4', divider: true },
            { id: 'edit:copy-pose', label: 'Copy Pose at Frame', icon: 'content_copy', shortcut: 'Ctrl+Shift+C', disabled: !props.hasSelection },
            { id: 'edit:paste-pose', label: 'Paste Pose at Frame', icon: 'content_paste', shortcut: 'Ctrl+Shift+V', disabled: !props.hasClipboardPose },
            { id: 'edit:duplicate', label: 'Duplicate Object', icon: 'control_point_duplicate', shortcut: 'Ctrl+D', disabled: !props.hasSelection },
            { id: 'd5', divider: true },
            { id: 'edit:select-all', label: 'Select All Objects', icon: 'select_all', shortcut: 'Ctrl+A' },
            { id: 'edit:deselect', label: 'Deselect', icon: 'deselect', shortcut: 'Esc', disabled: !props.hasSelection },
            { id: 'edit:delete', label: 'Delete Selected', icon: 'delete', shortcut: 'Del', danger: true, disabled: !props.hasSelection }
        ]
    },
    {
        id: 'view',
        label: 'View',
        items: [
            { id: 'view:zoom-in', label: 'Zoom In', icon: 'zoom_in', shortcut: 'Ctrl++' },
            { id: 'view:zoom-out', label: 'Zoom Out', icon: 'zoom_out', shortcut: 'Ctrl+-' },
            { id: 'view:fit-scene', label: 'Fit Scene to View', icon: 'fit_screen', shortcut: 'F' },
            { id: 'view:reset-zoom', label: 'Reset Zoom (100%)', icon: 'center_focus_strong' },
            { id: 'd6', divider: true },
            { id: 'view:toggle-left', label: 'Object Hierarchy Panel', checked: props.uiPrefs.showLeftPanel, shortcut: '[' },
            { id: 'view:toggle-right', label: 'Properties & Scene Panel', checked: props.uiPrefs.showRightPanel, shortcut: ']' },
            { id: 'view:toggle-timeline', label: 'Animation Timeline', checked: props.uiPrefs.showTimeline, shortcut: 'T' },
            { id: 'view:toggle-clips', label: 'Clip Sequence Strip', checked: props.uiPrefs.showClipNavigator, shortcut: 'C' },
            { id: 'd7', divider: true },
            { id: 'view:full-canvas', label: 'Full Canvas View', checked: props.uiPrefs.isFullCanvas, shortcut: 'Tab' }
        ]
    },
    {
        id: 'object',
        label: 'Object',
        items: [
            { id: 'object:add', label: 'Add Shape / Text / Path...', icon: 'add_box', shortcut: 'N' },
            { id: 'object:duplicate', label: 'Duplicate Object', icon: 'content_copy', shortcut: 'Ctrl+D', disabled: !props.hasSelection },
            { id: 'd8', divider: true },
            { id: 'object:parent-last', label: 'Parent Selection to Last', icon: 'account_tree', shortcut: 'Ctrl+P', disabled: !props.canParentSelection },
            { id: 'object:unparent', label: 'Move to Root Level', icon: 'subdirectory_arrow_left', shortcut: 'Ctrl+Shift+P', disabled: !props.canUnparentSelection },
            { id: 'd9', divider: true },
            { id: 'object:bring-front', label: 'Bring to Front', icon: 'flip_to_front', disabled: !props.hasSelection },
            { id: 'object:send-back', label: 'Send to Back', icon: 'flip_to_back', disabled: !props.hasSelection },
            { id: 'd10', divider: true },
            { id: 'object:delete', label: 'Delete Object', icon: 'delete', shortcut: 'Del', danger: true, disabled: !props.hasSelection }
        ]
    },
    {
        id: 'animation',
        label: 'Animation',
        items: [
            { id: 'anim:play-pause', label: props.isPlaying ? 'Pause Scene' : 'Play Scene', icon: props.isPlaying ? 'pause' : 'play_arrow', shortcut: 'Space' },
            { id: 'anim:stop', label: 'Stop & Reset Playhead', icon: 'stop' },
            { id: 'anim:prev-frame', label: 'Previous Frame', icon: 'chevron_left', shortcut: ',' },
            { id: 'anim:next-frame', label: 'Next Frame', icon: 'chevron_right', shortcut: '.' },
            { id: 'd11', divider: true },
            { id: 'anim:prev-keyframe', label: 'Previous Keyframe', icon: 'skip_previous', shortcut: 'Alt+[' },
            { id: 'anim:next-keyframe', label: 'Next Keyframe', icon: 'skip_next', shortcut: 'Alt+]' },
            { id: 'anim:add-keyframe', label: 'Add / Update Keyframe', icon: 'diamond', shortcut: 'K' },
            { id: 'anim:delete-keyframe', label: 'Delete Keyframe', icon: 'delete_outline', disabled: !props.hasSelectedKeyframe },
            { id: 'd12', divider: true },
            { id: 'anim:toggle-onion', label: 'Onion Skinning', checked: props.onionSkinEnabled },
            { id: 'anim:toggle-autokey', label: 'Auto-Keyframing', checked: props.autoKey },
            { id: 'anim:toggle-camera', label: 'Camera Framing View', checked: props.cameraViewEnabled }
        ]
    },
    {
        id: 'scene',
        label: 'Scene',
        items: [
            { id: 'scene:add-clip', label: 'Add New Clip', icon: 'add_to_queue' },
            { id: 'scene:dup-clip', label: 'Duplicate Active Clip', icon: 'filter_none' },
            { id: 'scene:play-sequence', label: props.isSequencePlaying ? 'Pause Sequence Playback' : 'Play All Sequence', icon: props.isSequencePlaying ? 'pause_circle' : 'playlist_play' },
            { id: 'scene:open-props', label: 'Open Scene Inspector', icon: 'movie_filter' },
            { id: 'd13', divider: true },
            { id: 'scene:delete-clip', label: 'Delete Active Clip', icon: 'delete_sweep', danger: true, disabled: !props.canDeleteClip }
        ]
    },
    {
        id: 'help',
        label: 'Help',
        items: [
            { id: 'help:shortcuts', label: 'Keyboard Shortcuts', icon: 'keyboard', shortcut: '?' },
            { id: 'help:settings', label: 'Canvas & Studio Settings', icon: 'settings' }
        ]
    }
])

function toggleMenu(id: TopMenuDefinition['id']) {
    openMenuId.value = openMenuId.value === id ? null : id
}

function hoverMenu(id: TopMenuDefinition['id']) {
    if (openMenuId.value !== null) {
        openMenuId.value = id
    }
}

function triggerMenuItem(entry: MenuEntry) {
    if (entry.disabled || entry.divider) return
    openMenuId.value = null
    emit('action', entry.id)
}

function handleNameInput(event: Event) {
    emit('update:projectName', (event.target as HTMLInputElement).value)
}

function handleDocumentMouseDown(event: MouseEvent) {
    if (!openMenuId.value) return
    const target = event.target as Node | null
    if (menuRootRef.value && target && !menuRootRef.value.contains(target)) {
        openMenuId.value = null
    }
}

onMounted(() => {
    document.addEventListener('mousedown', handleDocumentMouseDown)
})

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', handleDocumentMouseDown)
})
</script>

<template>
    <header
        ref="menuRootRef"
        class="relative z-40 flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-2 select-none"
    >
        <!-- Left: App Logo, Switcher, Project Name & Desktop Menus -->
        <div class="flex min-w-0 items-center gap-1">
            <button
                type="button"
                class="flex shrink-0 items-center gap-1 rounded-control px-1.5 py-1 transition-colors hover:bg-secondary"
                title="Back to Start Screen"
                @click="emit('switch-mode', 'welcome')"
            >
                <span class="flex size-5 items-center justify-center rounded bg-primary text-white">
                    <span class="material-icons text-xs">movie_edit</span>
                </span>
                <span class="hidden 2xl:inline text-xs font-semibold tracking-tight text-foreground">FrameForge</span>
            </button>

            <button
                type="button"
                class="flex shrink-0 items-center gap-1 rounded-control px-1.5 py-0.5 text-[11px] font-medium text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Open independent Designer workspace"
                @click="emit('switch-mode', 'designer')"
            >
                <span class="material-icons text-xs">dashboard_customize</span>
                <span class="hidden lg:inline">Designer</span>
            </button>

            <span class="h-4 border-l border-border mx-0.5" />

            <!-- Top-Level Menu Bar -->
            <nav aria-label="Animator menu bar" class="flex items-center gap-0.5">
                <div
                    v-for="menu in menus"
                    :key="menu.id"
                    class="relative"
                >
                    <button
                        type="button"
                        class="rounded px-2 py-1 text-xs font-medium transition-colors"
                        :class="openMenuId === menu.id
                            ? 'bg-primary text-white'
                            : 'text-text hover:bg-secondary'"
                        @click.stop="toggleMenu(menu.id)"
                        @mouseenter="hoverMenu(menu.id)"
                    >
                        {{ menu.label }}
                    </button>

                    <!-- Dropdown Panel -->
                    <div
                        v-if="openMenuId === menu.id"
                        class="absolute left-0 top-full mt-0.5 min-w-56 rounded-panel border border-border bg-surface py-1 shadow-floating z-50"
                    >
                        <template v-for="item in menu.items" :key="item.id">
                            <div v-if="item.divider" class="my-1 border-t border-border/70" />
                            <button
                                v-else
                                type="button"
                                :disabled="item.disabled"
                                class="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs transition-colors"
                                :class="[
                                    item.disabled
                                        ? 'cursor-not-allowed text-muted/45'
                                        : item.danger
                                            ? 'text-danger hover:bg-danger/10'
                                            : 'text-text hover:bg-secondary'
                                ]"
                                @click.stop="triggerMenuItem(item)"
                            >
                                <span class="flex items-center gap-2 truncate">
                                    <span
                                        v-if="item.checked !== undefined"
                                        class="material-icons text-sm"
                                        :class="item.checked ? 'text-primary' : 'text-transparent'"
                                    >check</span>
                                    <span
                                        v-else-if="item.icon"
                                        class="material-icons text-sm"
                                        :class="item.danger ? 'text-danger' : 'text-muted'"
                                    >{{ item.icon }}</span>
                                    <span class="truncate">{{ item.label }}</span>
                                </span>
                                <span v-if="item.shortcut" class="shrink-0 font-mono text-[10px] text-muted">
                                    {{ item.shortcut }}
                                </span>
                            </button>
                        </template>
                    </div>
                </div>
            </nav>

            <span class="hidden xl:inline h-4 border-l border-border mx-1" />

            <!-- Project Name & Clip Tag (visible when wide enough to never crowd menu bar) -->
            <div class="hidden xl:flex min-w-0 items-center gap-1.5">
                <input
                    type="text"
                    :value="projectName"
                    class="w-28 2xl:w-36 truncate rounded px-1.5 py-0.5 text-xs font-medium text-text hover:bg-background focus:bg-background focus:ring-1 focus:ring-primary outline-none transition-colors"
                    placeholder="Project Name"
                    @change="handleNameInput"
                />
                <span
                    v-if="activeClipName"
                    class="hidden 2xl:inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-primary-dark"
                >
                    <span class="material-icons text-[12px]">movie</span>
                    <span class="truncate max-w-24">{{ activeClipName }}</span>
                </span>
            </div>
        </div>

        <!-- Floating Status Notice -->
        <Transition
            enter-active-class="transition duration-150 ease-out"
            enter-from-class="opacity-0 -translate-y-1"
            enter-to-class="opacity-100 translate-y-0"
            leave-active-class="transition duration-100 ease-in"
            leave-from-class="opacity-100 translate-y-0"
            leave-to-class="opacity-0 -translate-y-1"
        >
            <div
                v-if="notice"
                class="pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface/95 px-3 py-1 text-xs font-medium text-primary-dark shadow-panel backdrop-blur-xs"
            >
                <span class="material-icons text-sm text-primary">info</span>
                <span>{{ notice }}</span>
            </div>
        </Transition>

        <!-- Right: Compact Playback Transport, View Focus & Export -->
        <div class="flex shrink-0 items-center gap-1">
            <!-- Quick Undo/Redo -->
            <div class="hidden sm:flex items-center gap-0.5 pr-1 border-r border-border">
                <button
                    type="button"
                    :disabled="!canUndo"
                    class="flex size-7 items-center justify-center rounded text-muted transition-colors hover:bg-secondary hover:text-text disabled:opacity-35"
                    title="Undo (Ctrl+Z)"
                    @click="emit('action', 'edit:undo')"
                >
                    <span class="material-icons text-base">undo</span>
                </button>
                <button
                    type="button"
                    :disabled="!canRedo"
                    class="flex size-7 items-center justify-center rounded text-muted transition-colors hover:bg-secondary hover:text-text disabled:opacity-35"
                    title="Redo (Ctrl+Y)"
                    @click="emit('action', 'edit:redo')"
                >
                    <span class="material-icons text-base">redo</span>
                </button>
            </div>

            <!-- Compact Transport -->
            <div class="flex items-center gap-0.5 rounded-control bg-background px-1 py-0.5 border border-border">
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded transition-colors"
                    :class="isPlaying ? 'bg-primary text-white' : 'text-text hover:bg-secondary'"
                    :title="isPlaying ? 'Pause (Space)' : 'Play (Space)'"
                    @click="emit('action', 'anim:play-pause')"
                >
                    <span class="material-icons text-sm">{{ isPlaying ? 'pause' : 'play_arrow' }}</span>
                </button>
                <button
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted transition-colors hover:bg-secondary hover:text-text"
                    title="Stop & Rewind"
                    @click="emit('action', 'anim:stop')"
                >
                    <span class="material-icons text-sm">stop</span>
                </button>
                <span class="px-1.5 font-mono text-[11px] font-medium text-text tabular-nums">
                    {{ currentFrame }}/{{ totalFrames }}
                </span>
            </div>

            <!-- Full Canvas Focus Mode -->
            <button
                type="button"
                class="flex h-7 items-center gap-1 rounded-control px-2 text-xs font-medium transition-colors"
                :class="uiPrefs.isFullCanvas
                    ? 'bg-primary text-white'
                    : 'bg-background text-muted border border-border hover:bg-secondary hover:text-text'"
                title="Toggle Full Canvas View (Tab)"
                @click="emit('action', 'view:full-canvas')"
            >
                <span class="material-icons text-sm">{{ uiPrefs.isFullCanvas ? 'fullscreen_exit' : 'fullscreen' }}</span>
                <span class="hidden xl:inline">{{ uiPrefs.isFullCanvas ? 'Restore UI' : 'Full Canvas' }}</span>
            </button>

            <!-- Export -->
            <UiButton mode="primary" class="!py-1 !px-2.5 text-xs" @click="emit('action', 'file:export')">
                <span class="material-icons text-sm">movie</span>
                <span>Export</span>
            </UiButton>

            <!-- Shortcuts Help -->
            <button
                type="button"
                class="flex size-7 items-center justify-center rounded-control text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Keyboard Shortcuts (?)"
                @click="emit('action', 'help:shortcuts')"
            >
                <span class="material-icons text-base">help_outline</span>
            </button>
        </div>
    </header>
</template>
