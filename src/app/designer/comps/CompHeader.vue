<script setup lang="ts">
import UiButton from '@/ui/UiButton.vue'

defineProps<{
    projectName: string
    canUndo: boolean
    canRedo: boolean
    zoom: number
    notice?: string
}>()

const emit = defineEmits<{
    'update:projectName': [value: string]
    undo: []
    redo: []
    'new-project': []
    'open-project': []
    'save-project': []
    'import-svg': []
    'open-export': []
    'open-shortcuts': []
    'switch-mode': [mode: 'welcome' | 'designer' | 'animator']
    'zoom-in': []
    'zoom-out': []
    'reset-zoom': []
    'fit-view': []
}>()

function handleNameInput(event: Event) {
    const val = (event.target as HTMLInputElement).value
    emit('update:projectName', val)
}
</script>

<template>
    <header class="relative flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-2.5 select-none">
        <!-- Left: Logo & Project Name & Mode Switcher -->
        <div class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <button
                type="button"
                class="flex shrink-0 items-center gap-1.5 rounded-control px-1.5 py-1 text-left transition-colors hover:bg-secondary"
                title="Return to Welcome"
                @click="emit('switch-mode', 'welcome')"
            >
                <span class="flex size-7 items-center justify-center rounded-lg bg-primary text-white shadow-panel">
                    <span class="material-icons text-base">movie_edit</span>
                </span>
                <span class="hidden lg:inline text-sm font-semibold tracking-tight text-foreground">FrameForge</span>
            </button>

            <span class="hidden lg:inline h-4 shrink-0 border-l border-border" />

            <!-- Mode Tag & Switcher -->
            <div class="flex shrink-0 items-center gap-1">
                <span class="hidden xl:inline-flex rounded-full bg-primary-light px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-primary-dark">
                    DESIGNER
                </span>
                <button
                    type="button"
                    class="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-control px-2 py-1 text-xs text-muted transition-colors hover:bg-secondary hover:text-text"
                    title="Switch to Animator mode"
                    @click="emit('switch-mode', 'animator')"
                >
                    <span class="material-icons text-sm">animation</span>
                    <span>Animator</span>
                </button>
            </div>

            <span class="hidden sm:inline h-4 shrink-0 border-l border-border" />

            <!-- Project Name -->
            <div class="hidden sm:flex min-w-0 flex-1 items-center gap-1.5 max-w-44">
                <input
                    type="text"
                    :value="projectName"
                    class="w-24 md:w-32 xl:w-40 min-w-0 truncate rounded px-2 py-1 text-xs font-medium text-text hover:bg-background focus:bg-background focus:ring-1 focus:ring-primary outline-none transition-colors"
                    placeholder="Project Name"
                    @change="handleNameInput"
                />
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

        <!-- Right: Actions, History, Zoom & Export -->
        <div class="flex shrink-0 items-center gap-1">
            <!-- Undo / Redo -->
            <div class="flex items-center gap-0.5 border-r border-border pr-2 mr-1">
                <UiButton
                    mini
                    mode="ghost"
                    icon="undo"
                    :disabled="!canUndo"
                    title="Undo (Ctrl + Z)"
                    @click="emit('undo')"
                />
                <UiButton
                    mini
                    mode="ghost"
                    icon="redo"
                    :disabled="!canRedo"
                    title="Redo (Ctrl + Y)"
                    @click="emit('redo')"
                />
            </div>

            <!-- Quick File Controls -->
            <button
                type="button"
                class="hidden sm:flex size-8 items-center justify-center rounded-control text-muted transition-colors hover:bg-secondary hover:text-text"
                title="New Project (Ctrl + N)"
                @click="emit('new-project')"
            >
                <span class="material-icons text-lg">note_add</span>
            </button>

            <button
                type="button"
                class="hidden sm:flex size-8 items-center justify-center rounded-control text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Save Project (Ctrl + S)"
                @click="emit('save-project')"
            >
                <span class="material-icons text-lg">save</span>
            </button>

            <button
                type="button"
                class="hidden sm:flex size-8 items-center justify-center rounded-control text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Open Project (Ctrl + O)"
                @click="emit('open-project')"
            >
                <span class="material-icons text-lg">folder_open</span>
            </button>

            <button
                type="button"
                class="hidden sm:flex size-8 items-center justify-center rounded-control text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Import SVG"
                @click="emit('import-svg')"
            >
                <span class="material-icons text-lg">upload_file</span>
            </button>

            <!-- Zoom Controls -->
            <div class="flex items-center rounded-control border border-border bg-background p-0.5">
                <button
                    type="button"
                    class="size-7 rounded text-muted transition-colors hover:bg-surface hover:text-text"
                    title="Zoom Out (Ctrl + -)"
                    @click="emit('zoom-out')"
                >
                    <span class="material-icons text-base">remove</span>
                </button>
                <button
                    type="button"
                    class="min-w-11 px-1 text-center text-xs font-medium text-text transition-colors hover:text-primary"
                    title="Reset Zoom to 100%"
                    @click="emit('reset-zoom')"
                >
                    {{ Math.round(zoom * 100) }}%
                </button>
                <button
                    type="button"
                    class="size-7 rounded text-muted transition-colors hover:bg-surface hover:text-text"
                    title="Zoom In (Ctrl + +)"
                    @click="emit('zoom-in')"
                >
                    <span class="material-icons text-base">add</span>
                </button>
                <button
                    type="button"
                    class="size-7 rounded text-muted transition-colors hover:bg-surface hover:text-text border-l border-border ml-0.5 pl-0.5"
                    title="Fit Content to View (F)"
                    @click="emit('fit-view')"
                >
                    <span class="material-icons text-base">fit_screen</span>
                </button>
            </div>

            <!-- Export Button -->
            <UiButton mode="primary" class="!py-1.5 !px-3 text-xs" @click="emit('open-export')">
                <span class="material-icons text-base">download</span>
                <span>Export</span>
            </UiButton>

            <!-- Shortcuts Help -->
            <button
                type="button"
                class="size-8 rounded-control text-muted transition-colors hover:bg-secondary hover:text-text"
                title="Keyboard Shortcuts"
                @click="emit('open-shortcuts')"
            >
                <span class="material-icons text-lg">help_outline</span>
            </button>
        </div>
    </header>
</template>
