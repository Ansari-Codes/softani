<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '@/ui/UiButton.vue'
import CompContextMenu, { type ContextMenuItem } from '@/comps/CompContextMenu.vue'
import type { DesignerObject, LayerRow } from '../types'
import {
    getAllDescendantIds,
    getObjectParentId,
    wouldCreateCycle
} from '@/funcs/hierarchy.fun'

const props = withDefaults(defineProps<{
    objects: DesignerObject[]
    selectedIds: string[]
    hierarchyMode?: boolean
    width?: number
    collapsible?: boolean
}>(), {
    hierarchyMode: true,
    width: 256,
    collapsible: false
})

const emit = defineEmits<{
    select: [id: string, additive: boolean]
    'request-add': []
    'toggle-hidden': [id: string]
    'toggle-locked': [id: string]
    rename: [id: string, name: string]
    reparent: [objectId: string, newParentId: string | null]
    'parent-selection': []
    'unparent-selection': []
    reorder: [id: string, direction: -1 | 1]
    'reorder-relative': [sourceId: string, targetId: string, position: 'before' | 'after']
    'bring-front': [id: string]
    'send-back': [id: string]
    delete: [id: string]
    duplicate: [id: string]
    collapse: []
}>()

const searchQuery = ref('')
const renamingId = ref<string | null>(null)
const renameValue = ref('')
const collapsedIds = ref<Set<string>>(new Set())

// Drag-and-drop reparenting & sibling reordering state
const draggedObjectId = ref<string | null>(null)
const dropTarget = ref<{
    id: string | null
    mode: 'before' | 'inside' | 'after' | 'root'
} | null>(null)

// Context Menu State
const contextMenu = ref<{
    visible: boolean
    x: number
    y: number
    objectId: string | null
}>({
    visible: false,
    x: 0,
    y: 0,
    objectId: null
})

function openContextMenu(event: MouseEvent, objectId: string) {
    event.preventDefault()
    if (!props.selectedIds.includes(objectId)) {
        emit('select', objectId, false)
    }
    contextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        objectId
    }
}

function closeContextMenu() {
    contextMenu.value.visible = false
}

function toggleNodeCollapse(nodeId: string) {
    const next = new Set(collapsedIds.value)
    if (next.has(nodeId)) {
        next.delete(nodeId)
    } else {
        next.add(nodeId)
    }
    collapsedIds.value = next
}

const rows = computed<LayerRow[]>(() => {
    const list: LayerRow[] = []
    const filter = searchQuery.value.trim().toLowerCase()
    const idSet = new Set(props.objects.map(o => o.id))
    const visited = new Set<string>()

    const childrenByParent = new Map<string, DesignerObject[]>()
    for (const obj of props.objects) {
        const pId = getObjectParentId(obj)
        if (pId && idSet.has(pId) && pId !== obj.id) {
            const arr = childrenByParent.get(pId)
            if (arr) arr.push(obj)
            else childrenByParent.set(pId, [obj])
        }
    }

    function matchesSelfOrDescendant(obj: DesignerObject, guard: Set<string> = new Set()): boolean {
        if (!filter) return true
        if (obj.name.toLowerCase().includes(filter)) return true
        if (guard.has(obj.id)) return false
        guard.add(obj.id)
        const children = childrenByParent.get(obj.id) ?? []
        return children.some(child => matchesSelfOrDescendant(child, guard))
    }

    function appendNode(obj: DesignerObject, depth: number) {
        if (visited.has(obj.id)) return
        if (!matchesSelfOrDescendant(obj)) return
        visited.add(obj.id)

        const children = childrenByParent.get(obj.id) ?? []
        const hasChildren = children.length > 0
        const isCollapsed = collapsedIds.value.has(obj.id) && !filter

        list.push({
            object: obj,
            depth,
            hasChildren,
            isExpanded: hasChildren ? !isCollapsed : undefined
        })

        if (hasChildren && !isCollapsed) {
            for (const child of children) {
                appendNode(child, depth + 1)
            }
        }
    }

    for (const obj of props.objects) {
        const pId = getObjectParentId(obj)
        if (!pId || !idSet.has(pId) || pId === obj.id) {
            appendNode(obj, 0)
        }
    }

    return list
})

const hasAnySelectedChild = computed(() => {
    return props.objects.some(
        o => props.selectedIds.includes(o.id) && getObjectParentId(o) !== null
    )
})

const contextMenuItems = computed<ContextMenuItem[]>(() => {
    const id = contextMenu.value.objectId
    const target = props.objects.find(o => o.id === id)
    if (!target) return []

    const hasParent = getObjectParentId(target) !== null
    const canParentMulti = props.selectedIds.length >= 2

    return [
        { id: 'rename', label: 'Rename', icon: 'edit', shortcut: 'F2' },
        { id: 'duplicate', label: 'Duplicate', icon: 'content_copy', shortcut: 'Ctrl+D' },
        { id: 'div-h1', divider: true },
        {
            id: 'parent-selection',
            label: 'Make Children of Last Selected',
            icon: 'account_tree',
            shortcut: 'Ctrl+P',
            disabled: !canParentMulti
        },
        {
            id: 'move-to-root',
            label: 'Move to Root Level',
            icon: 'subdirectory_arrow_left',
            shortcut: 'Ctrl+Shift+P',
            disabled: !hasParent
        },
        { id: 'div-h2', divider: true },
        {
            id: 'toggle-lock',
            label: target.locked ? 'Unlock' : 'Lock',
            icon: target.locked ? 'lock_open' : 'lock'
        },
        {
            id: 'toggle-hidden',
            label: target.hidden ? 'Show' : 'Hide',
            icon: target.hidden ? 'visibility' : 'visibility_off'
        },
        { id: 'div-order', divider: true },
        { id: 'reorder-up', label: 'Move Forward', icon: 'arrow_upward' },
        { id: 'reorder-down', label: 'Move Backward', icon: 'arrow_downward' },
        { id: 'bring-front', label: 'Bring to Front', icon: 'flip_to_front' },
        { id: 'send-back', label: 'Send to Back', icon: 'flip_to_back' },
        { id: 'div-del', divider: true },
        { id: 'delete', label: 'Delete', icon: 'delete', shortcut: 'Del', danger: true }
    ]
})

function handleContextMenuSelect(actionId: string) {
    const id = contextMenu.value.objectId
    if (!id) return
    const target = props.objects.find(o => o.id === id)
    if (!target) return

    switch (actionId) {
        case 'rename':
            beginRename(target)
            break
        case 'duplicate':
            emit('duplicate', id)
            break
        case 'parent-selection':
            emit('parent-selection')
            break
        case 'move-to-root':
            emit('reparent', id, null)
            break
        case 'toggle-lock':
            emit('toggle-locked', id)
            break
        case 'toggle-hidden':
            emit('toggle-hidden', id)
            break
        case 'reorder-up':
            emit('reorder', id, 1)
            break
        case 'reorder-down':
            emit('reorder', id, -1)
            break
        case 'bring-front':
            emit('bring-front', id)
            break
        case 'send-back':
            emit('send-back', id)
            break
        case 'delete':
            emit('delete', id)
            break
    }
}

function beginRename(object: DesignerObject) {
    renamingId.value = object.id
    renameValue.value = object.name
    closeContextMenu()
}

function finishRename(object: DesignerObject) {
    if (renamingId.value !== object.id) return
    const val = renameValue.value.trim()
    if (val && val !== object.name) {
        emit('rename', object.id, val)
    }
    renamingId.value = null
}

function handleKeydown(event: KeyboardEvent, object: DesignerObject) {
    if (event.key === 'F2') {
        event.preventDefault()
        beginRename(object)
    }
}

function canDropInside(sourceId: string, targetId: string): boolean {
    if (sourceId === targetId) return false
    return !wouldCreateCycle(sourceId, targetId, props.objects)
}

function handleDragStart(event: DragEvent, object: DesignerObject) {
    if (renamingId.value === object.id) {
        event.preventDefault()
        return
    }
    draggedObjectId.value = object.id
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', object.id)
    }
}

function handleRowDragOver(event: DragEvent, target: DesignerObject) {
    if (!draggedObjectId.value || draggedObjectId.value === target.id) {
        return
    }
    const desc = getAllDescendantIds(draggedObjectId.value, props.objects)
    if (desc.has(target.id)) {
        dropTarget.value = null
        return
    }

    event.preventDefault()
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
    }

    const el = event.currentTarget as HTMLElement
    const rect = el.getBoundingClientRect()
    const relY = (event.clientY - rect.top) / Math.max(1, rect.height)

    let mode: 'before' | 'inside' | 'after' = 'inside'
    if (relY < 0.28) mode = 'before'
    else if (relY > 0.72) mode = 'after'
    else mode = canDropInside(draggedObjectId.value, target.id) ? 'inside' : 'after'

    dropTarget.value = { id: target.id, mode }
}

function handleRowDrop(event: DragEvent, target: DesignerObject) {
    event.preventDefault()
    const sourceId = draggedObjectId.value || event.dataTransfer?.getData('text/plain') || null
    const currentMode = dropTarget.value?.id === target.id ? dropTarget.value.mode : 'inside'

    if (sourceId && sourceId !== target.id) {
        if (currentMode === 'inside') {
            if (canDropInside(sourceId, target.id)) {
                emit('reparent', sourceId, target.id)
                collapsedIds.value.delete(target.id)
            }
        } else if (currentMode === 'before' || currentMode === 'after') {
            const targetParent = getObjectParentId(target)
            const sourceObj = props.objects.find(o => o.id === sourceId)
            const sourceParent = sourceObj ? getObjectParentId(sourceObj) : null
            if (sourceParent !== targetParent) {
                emit('reparent', sourceId, targetParent)
            }
            emit('reorder-relative', sourceId, target.id, currentMode)
        }
    }

    clearDragState()
}

function handleRootDragOver(event: DragEvent) {
    if (!draggedObjectId.value) return
    event.preventDefault()
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
    }
    dropTarget.value = { id: null, mode: 'root' }
}

function handleRootDrop(event: DragEvent) {
    event.preventDefault()
    const sourceId = draggedObjectId.value || event.dataTransfer?.getData('text/plain') || null
    if (sourceId) {
        emit('reparent', sourceId, null)
    }
    clearDragState()
}

function clearDragState() {
    draggedObjectId.value = null
    dropTarget.value = null
}

function getObjectIcon(kind: DesignerObject['kind'], hasChildren = false): string {
    if (kind === 'group') return 'folder_open'
    if (hasChildren) return 'account_tree'
    switch (kind) {
        case 'rect': return 'crop_square'
        case 'ellipse': return 'circle'
        case 'polygon': return 'hexagon'
        case 'star': return 'star_outline'
        case 'line': return 'horizontal_rule'
        case 'curve': return 'show_chart'
        case 'pen': return 'gesture'
        case 'text': return 'title'
        case 'svg': return 'polyline'
        case 'image': return 'image'
        default: return 'widgets'
    }
}
</script>

<template>
    <aside
        class="flex shrink-0 flex-col border-r border-border bg-surface select-none relative"
        :style="{ width: `${width}px` }"
    >
        <!-- Header -->
        <div class="flex h-10 shrink-0 items-center justify-between border-b border-border px-2.5">
            <div class="flex items-center gap-1.5 min-w-0">
                <span class="material-icons text-base text-muted">account_tree</span>
                <h2 class="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">Objects</h2>
            </div>
            <div class="flex items-center gap-1">
                <button
                    type="button"
                    class="flex items-center gap-0.5 rounded-control bg-primary-light px-2 py-0.5 text-[11px] font-semibold text-primary-dark transition-colors hover:bg-secondary"
                    title="Add a new object"
                    @click="emit('request-add')"
                >
                    <span class="material-icons text-sm">add</span>
                    <span>Add</span>
                </button>
                <button
                    v-if="collapsible"
                    type="button"
                    class="flex size-6 items-center justify-center rounded text-muted hover:bg-secondary hover:text-text"
                    title="Hide Objects Panel"
                    @click="emit('collapse')"
                >
                    <span class="material-icons text-sm">chevron_left</span>
                </button>
            </div>
        </div>

        <!-- Search Filter -->
        <div class="border-b border-border p-1.5">
            <div class="flex items-center gap-1.5 rounded-control bg-background px-2 py-1 text-xs border border-border">
                <span class="material-icons text-sm text-muted">search</span>
                <input
                    v-model="searchQuery"
                    type="text"
                    placeholder="Filter hierarchy..."
                    class="w-full min-w-0 bg-transparent text-xs text-text placeholder:text-subtle outline-none"
                />
                <button
                    v-if="searchQuery"
                    type="button"
                    class="text-muted hover:text-text"
                    @click="searchQuery = ''"
                >
                    <span class="material-icons text-xs">close</span>
                </button>
            </div>
        </div>

        <!-- Hierarchy Toolbar -->
        <div class="flex items-center justify-between border-b border-border px-2.5 py-1 bg-background/50">
            <span class="text-[11px] font-medium text-muted">
                {{ objects.length }} {{ objects.length === 1 ? 'item' : 'items' }}
            </span>
            <div class="flex items-center gap-0.5">
                <button
                    type="button"
                    class="size-6 flex items-center justify-center rounded text-muted hover:bg-secondary hover:text-text transition-colors disabled:opacity-30 disabled:pointer-events-none"
                    title="Make selected objects children of last selected (Ctrl + P)"
                    :disabled="selectedIds.length < 2"
                    @click="emit('parent-selection')"
                >
                    <span class="material-icons text-sm">account_tree</span>
                </button>
                <button
                    type="button"
                    class="size-6 flex items-center justify-center rounded text-muted hover:bg-secondary hover:text-text transition-colors disabled:opacity-30 disabled:pointer-events-none"
                    title="Move selected child objects to root level (Ctrl + Shift + P)"
                    :disabled="!hasAnySelectedChild"
                    @click="emit('unparent-selection')"
                >
                    <span class="material-icons text-sm">subdirectory_arrow_left</span>
                </button>
            </div>
        </div>

        <!-- Tree Rows Container -->
        <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
            <div v-if="rows.length === 0" class="px-3 py-8 text-center text-xs text-muted">
                <span class="material-icons text-2xl text-subtle mb-1 block">filter_none</span>
                {{ searchQuery ? 'No matching objects found.' : 'No objects yet. Click Add to create one.' }}
            </div>

            <div
                v-for="{ object, depth, hasChildren, isExpanded } in rows"
                :key="object.id"
                :draggable="renamingId !== object.id"
                class="group relative mb-0.5 flex h-7.5 items-center gap-1 rounded-control pr-1 transition-colors cursor-pointer"
                :class="[
                    selectedIds.includes(object.id)
                        ? 'bg-primary-light text-primary-dark font-medium shadow-2xs'
                        : 'text-text hover:bg-background',
                    dropTarget?.id === object.id && dropTarget.mode === 'inside'
                        ? 'ring-2 ring-primary bg-secondary'
                        : '',
                    draggedObjectId === object.id ? 'opacity-45' : ''
                ]"
                :style="{ paddingLeft: `${depth ? depth * 16 + 8 : 8}px` }"
                @keydown="handleKeydown($event, object)"
                @contextmenu="openContextMenu($event, object.id)"
                @dragstart="handleDragStart($event, object)"
                @dragover="handleRowDragOver($event, object)"
                @drop="handleRowDrop($event, object)"
                @dragend="clearDragState"
            >
                <!-- Reorder indicator lines -->
                <div
                    v-if="dropTarget?.id === object.id && dropTarget.mode === 'before'"
                    class="pointer-events-none absolute left-1 right-1 top-0 h-0.5 bg-primary"
                />
                <div
                    v-if="dropTarget?.id === object.id && dropTarget.mode === 'after'"
                    class="pointer-events-none absolute bottom-0 left-1 right-1 h-0.5 bg-primary"
                />

                <!-- Hierarchy Indent Connectors -->
                <span
                    v-if="depth > 0"
                    class="pointer-events-none h-4 w-2 border-b border-l border-border-strong/80 rounded-bl-xs shrink-0 -ml-2.5 mr-0.5"
                />

                <!-- Expand/Collapse Chevron for Any Parent Object -->
                <button
                    v-if="hasChildren"
                    type="button"
                    class="size-4 flex items-center justify-center text-muted hover:text-text shrink-0 -ml-0.5"
                    :title="isExpanded ? 'Collapse children' : 'Expand children'"
                    @click.stop="toggleNodeCollapse(object.id)"
                >
                    <span class="material-icons text-xs transition-transform" :class="isExpanded ? 'rotate-90' : ''">
                        chevron_right
                    </span>
                </button>

                <!-- Object Icon -->
                <span
                    class="material-icons shrink-0 text-sm"
                    :class="selectedIds.includes(object.id) ? 'text-primary' : (hasChildren ? 'text-primary-dark' : 'text-muted')"
                >
                    {{ getObjectIcon(object.kind, Boolean(hasChildren)) }}
                </span>

                <!-- Name / Inline Rename Input -->
                <input
                    v-if="renamingId === object.id"
                    v-model="renameValue"
                    autofocus
                    class="min-w-0 flex-1 rounded border border-primary bg-surface px-1 text-xs outline-none"
                    @click.stop
                    @mousedown.stop
                    @keydown.enter.prevent="finishRename(object)"
                    @keydown.esc="renamingId = null"
                    @blur="finishRename(object)"
                />
                <button
                    v-else
                    type="button"
                    class="min-w-0 flex-1 truncate text-left text-xs"
                    :title="`${object.name} · Drag onto node to parent · Double-click to rename`"
                    @click="emit('select', object.id, $event.shiftKey || $event.ctrlKey || $event.metaKey)"
                    @dblclick="beginRename(object)"
                >
                    {{ object.name }}
                </button>

                <!-- Visibility Toggle Button -->
                <button
                    type="button"
                    class="size-5.5 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text transition-colors"
                    :title="object.hidden ? 'Show object' : 'Hide object'"
                    @click.stop="emit('toggle-hidden', object.id)"
                >
                    <span class="material-icons text-xs">
                        {{ object.hidden ? 'visibility_off' : 'visibility' }}
                    </span>
                </button>

                <!-- Lock Toggle Button -->
                <button
                    type="button"
                    class="size-5.5 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text transition-colors"
                    :title="object.locked ? 'Unlock object' : 'Lock object'"
                    @click.stop="emit('toggle-locked', object.id)"
                >
                    <span class="material-icons text-xs">
                        {{ object.locked ? 'lock' : 'lock_open' }}
                    </span>
                </button>

                <!-- Sibling Layer Order Controls (when selected) -->
                <div v-if="selectedIds.includes(object.id)" class="flex items-center">
                    <button
                        type="button"
                        class="size-5 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text"
                        title="Move layer up"
                        @click.stop="emit('reorder', object.id, 1)"
                    >
                        <span class="material-icons text-xs">arrow_upward</span>
                    </button>
                    <button
                        type="button"
                        class="size-5 flex items-center justify-center rounded text-muted hover:bg-surface hover:text-text"
                        title="Move layer down"
                        @click.stop="emit('reorder', object.id, -1)"
                    >
                        <span class="material-icons text-xs">arrow_downward</span>
                    </button>
                </div>
            </div>

            <!-- Root Drop Zone (when dragging an object) -->
            <div
                v-if="draggedObjectId"
                class="mt-2 rounded-control border border-dashed px-2 py-2 text-center text-[11px] transition-colors"
                :class="dropTarget?.mode === 'root'
                    ? 'border-primary bg-primary-light/60 text-primary-dark font-semibold'
                    : 'border-border-strong text-muted'"
                @dragover="handleRootDragOver"
                @drop="handleRootDrop"
            >
                Drop here to move to Root level
            </div>
        </div>

        <!-- Footer Actions -->
        <div class="grid grid-cols-2 gap-1.5 border-t border-border p-2 bg-surface">
            <UiButton mode="outline" class="w-full !px-2 !py-1 text-xs" @click="emit('request-add')">
                <span class="material-icons text-sm">add</span>
                <span>Add</span>
            </UiButton>
            <UiButton
                mode="outline"
                class="w-full !px-2 !py-1 text-xs"
                :disabled="selectedIds.length < 2 && !hasAnySelectedChild"
                :title="selectedIds.length >= 2 ? 'Make selected children of last selected (Ctrl+P)' : 'Move to root level (Ctrl+Shift+P)'"
                @click="selectedIds.length >= 2 ? emit('parent-selection') : emit('unparent-selection')"
            >
                <span class="material-icons text-sm">{{ selectedIds.length >= 2 ? 'account_tree' : 'subdirectory_arrow_left' }}</span>
                <span>{{ selectedIds.length >= 2 ? 'Parent' : 'To Root' }}</span>
            </UiButton>
        </div>

        <!-- Context Menu -->
        <CompContextMenu
            :visible="contextMenu.visible"
            :x="contextMenu.x"
            :y="contextMenu.y"
            :items="contextMenuItems"
            @select="handleContextMenuSelect"
            @close="closeContextMenu"
        />
    </aside>
</template>
