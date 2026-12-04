import type { DesignerObject } from '@/app/designer/types'
import { cloneDesignerObjects, generateUniqueId, remapObjectsWithNewIds } from '@/funcs/object-factory.fun'

export { generateUniqueId }

let clipboardBuffer: DesignerObject[] = []

/**
 * Copies the provided objects into the memory clipboard, preserving anchors, control handles, and hierarchy.
 */
export function copyToClipboard(objects: DesignerObject[]): void {
    clipboardBuffer = cloneDesignerObjects(objects)
}

/**
 * Pastes clipboard objects with fresh IDs and preserved parent-child links,
 * offsetting top-most pasted nodes only so nested children stay aligned.
 */
export function pasteFromClipboard(offset = 20): DesignerObject[] {
    if (clipboardBuffer.length === 0) return []
    const { objects } = remapObjectsWithNewIds(clipboardBuffer, offset, offset, ' copy')
    return objects
}

export function hasClipboardContent(): boolean {
    return clipboardBuffer.length > 0
}
