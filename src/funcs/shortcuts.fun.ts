export interface ShortcutEntry {
    key: string
    label: string
    category: 'General' | 'Tools' | 'View' | 'Hierarchy' | 'Animation'
}

export const DESIGNER_SHORTCUTS: ShortcutEntry[] = [
    { category: 'General', key: 'Ctrl + N', label: 'New project' },
    { category: 'General', key: 'Ctrl + O', label: 'Open project' },
    { category: 'General', key: 'Ctrl + S', label: 'Save project (.ffproj)' },
    { category: 'General', key: 'Ctrl + Z', label: 'Undo' },
    { category: 'General', key: 'Ctrl + Shift + Z / Ctrl + Y', label: 'Redo' },
    { category: 'General', key: 'Ctrl + C', label: 'Copy selection' },
    { category: 'General', key: 'Ctrl + V', label: 'Paste objects' },
    { category: 'General', key: 'Ctrl + D', label: 'Duplicate selection' },
    { category: 'General', key: 'Ctrl + A', label: 'Select all objects / anchors' },
    { category: 'General', key: 'Ctrl + Shift + A', label: 'Deselect all' },
    { category: 'General', key: 'Delete / Backspace', label: 'Delete selection or anchors' },
    { category: 'General', key: 'Escape', label: 'Cancel drawing or clear selection' },
    { category: 'General', key: 'F2', label: 'Rename selected object in tree' },
    { category: 'General', key: 'Arrow Keys', label: 'Nudge 1px (Shift: 10px)' },

    { category: 'Hierarchy', key: 'Ctrl + P', label: 'Parent selection to last picked' },
    { category: 'Hierarchy', key: 'Ctrl + Shift + P', label: 'Move selection to root level' },

    { category: 'Tools', key: 'V', label: 'Select / Transform tool' },
    { category: 'Tools', key: 'A', label: 'Direct Anchor Edit tool' },
    { category: 'Tools', key: 'R', label: 'Insert Rectangle' },
    { category: 'Tools', key: 'O', label: 'Insert Ellipse' },
    { category: 'Tools', key: 'L', label: 'Insert Line' },
    { category: 'Tools', key: 'P', label: 'Bézier Pen tool' },
    { category: 'Tools', key: 'B', label: 'Freeform Brush tool' },
    { category: 'Tools', key: 'T', label: 'Insert Text' },
    { category: 'Tools', key: 'H', label: 'Hand / Pan tool' },

    { category: 'View', key: 'Space + Drag', label: 'Pan canvas' },
    { category: 'View', key: 'F', label: 'Fit selection / scene in view' },
    { category: 'View', key: '+ / -', label: 'Zoom in / out' },
    { category: 'View', key: 'Mouse Wheel', label: 'Zoom at cursor' }
]

export const ANIMATOR_SHORTCUTS: ShortcutEntry[] = [
    { category: 'General', key: 'Ctrl + N', label: 'New animation project' },
    { category: 'General', key: 'Ctrl + O', label: 'Open project (.ffproj)' },
    { category: 'General', key: 'Ctrl + S', label: 'Save project archive (.ffproj)' },
    { category: 'General', key: 'Ctrl + Z', label: 'Undo' },
    { category: 'General', key: 'Ctrl + Shift + Z / Ctrl + Y', label: 'Redo' },
    { category: 'General', key: 'Ctrl + C', label: 'Copy pose / keyframe state' },
    { category: 'General', key: 'Ctrl + V', label: 'Paste pose at current frame' },
    { category: 'General', key: 'Ctrl + D', label: 'Duplicate selected object(s)' },
    { category: 'General', key: 'Ctrl + A', label: 'Select all objects in scene' },
    { category: 'General', key: 'Delete / Backspace', label: 'Delete selected keyframe or object' },
    { category: 'General', key: 'Escape / Enter', label: 'Clear selection or finish drawing' },

    { category: 'Animation', key: 'Space', label: 'Play / Pause scene' },
    { category: 'Animation', key: 'Left / Right Arrow', label: 'Previous / Next frame' },
    { category: 'Animation', key: 'Ctrl + Left / Right', label: 'Previous / Next keyframe' },
    { category: 'Animation', key: 'Home / End', label: 'First / Last frame' },
    { category: 'Animation', key: 'K', label: 'Add / Update keyframe at frame' },

    { category: 'Tools', key: 'V', label: 'Select / Transform tool' },
    { category: 'Tools', key: 'P', label: 'Bézier Pen tool' },
    { category: 'Tools', key: 'B', label: 'Freeform Sketch tool' },
    { category: 'Tools', key: 'H', label: 'Hand / Pan tool' },

    { category: 'View', key: '+ / -', label: 'Zoom in / out canvas' },
    { category: 'View', key: 'F', label: 'Fit scene to canvas' },
    { category: 'View', key: 'Tab', label: 'Toggle side panels / Full Canvas' },
    { category: 'View', key: 'Space + Drag', label: 'Pan canvas viewport' }
]

export function filterShortcuts(entries: ShortcutEntry[], query: string): ShortcutEntry[] {
    const q = query.trim().toLowerCase()
    if (!q) return entries
    return entries.filter(
        entry =>
            entry.label.toLowerCase().includes(q) ||
            entry.key.toLowerCase().includes(q) ||
            entry.category.toLowerCase().includes(q)
    )
}
