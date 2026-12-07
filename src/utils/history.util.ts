import type { DesignerObject, DesignerPreset } from '@/app/designer/types'
import type { AnimationClip, ObjectAnimation } from '@/app/animator/types'
import { clonePresets } from '@/funcs/preset.fun'
import { cloneClip } from '@/funcs/scene.fun'

export interface HistoryRecord {
    objects: DesignerObject[]
    selectedIds: string[]
    description: string
    presets?: DesignerPreset[]
}

export class HistoryManager {
    private past: HistoryRecord[] = []
    private future: HistoryRecord[] = []
    private maxHistory = 50

    constructor(maxHistory = 50) {
        this.maxHistory = maxHistory
    }

    /**
     * Deep-clones the list of objects for snapshot storage, preserving anchors and control handles.
     */
    private cloneObjects(objects: DesignerObject[]): DesignerObject[] {
        return objects.map(obj => ({
            ...obj,
            points: obj.points ? obj.points.map(p => ({ ...p })) : [],
            anchors: obj.anchors
                ? obj.anchors.map(a => ({
                    ...a,
                    handleIn: a.handleIn ? { ...a.handleIn } : null,
                    handleOut: a.handleOut ? { ...a.handleOut } : null
                }))
                : undefined,
            gradientStops: obj.gradientStops ? obj.gradientStops.map(s => ({ ...s })) : undefined
        }))
    }

    /**
     * Records a new state in the undo history. Clears the redo stack.
     */
    public record(
        objects: DesignerObject[],
        selectedIds: string[],
        description = 'Action',
        presets?: DesignerPreset[]
    ): void {
        this.past.push({
            objects: this.cloneObjects(objects),
            selectedIds: [...selectedIds],
            description,
            presets: presets ? clonePresets(presets) : undefined
        })

        if (this.past.length > this.maxHistory) {
            this.past.shift()
        }

        this.future = []
    }

    public canUndo(): boolean {
        return this.past.length > 0
    }

    public canRedo(): boolean {
        return this.future.length > 0
    }

    /**
     * Undoes the last recorded action and returns the previous state.
     */
    public undo(
        currentObjects: DesignerObject[],
        currentSelectedIds: string[],
        currentPresets?: DesignerPreset[]
    ): HistoryRecord | null {
        if (!this.canUndo()) return null

        const previous = this.past.pop()!

        this.future.push({
            objects: this.cloneObjects(currentObjects),
            selectedIds: [...currentSelectedIds],
            description: previous.description,
            presets: currentPresets ? clonePresets(currentPresets) : undefined
        })

        return {
            objects: this.cloneObjects(previous.objects),
            selectedIds: [...previous.selectedIds],
            description: previous.description,
            presets: previous.presets ? clonePresets(previous.presets) : undefined
        }
    }

    /**
     * Redoes the last undone action.
     */
    public redo(
        currentObjects: DesignerObject[],
        currentSelectedIds: string[],
        currentPresets?: DesignerPreset[]
    ): HistoryRecord | null {
        if (!this.canRedo()) return null

        const next = this.future.pop()!

        this.past.push({
            objects: this.cloneObjects(currentObjects),
            selectedIds: [...currentSelectedIds],
            description: next.description,
            presets: currentPresets ? clonePresets(currentPresets) : undefined
        })

        return {
            objects: this.cloneObjects(next.objects),
            selectedIds: [...next.selectedIds],
            description: next.description,
            presets: next.presets ? clonePresets(next.presets) : undefined
        }
    }

    public clear(): void {
        this.past = []
        this.future = []
    }
}

export interface AnimatorHistoryRecord {
    objects: DesignerObject[]
    animations: ObjectAnimation[]
    selectedIds: string[]
    description: string
}

export class AnimatorHistoryManager {
    private past: AnimatorHistoryRecord[] = []
    private future: AnimatorHistoryRecord[] = []
    private maxHistory = 50

    constructor(maxHistory = 50) {
        this.maxHistory = maxHistory
    }

    private cloneObjects(objects: DesignerObject[]): DesignerObject[] {
        return objects.map(obj => ({
            ...obj,
            points: obj.points ? obj.points.map(p => ({ ...p })) : [],
            anchors: obj.anchors
                ? obj.anchors.map(a => ({
                    ...a,
                    handleIn: a.handleIn ? { ...a.handleIn } : null,
                    handleOut: a.handleOut ? { ...a.handleOut } : null
                }))
                : undefined,
            gradientStops: obj.gradientStops ? obj.gradientStops.map(s => ({ ...s })) : undefined
        }))
    }

    private cloneAnimations(animations: ObjectAnimation[]): ObjectAnimation[] {
        return animations.map(anim => ({
            id: anim.id,
            objectId: anim.objectId,
            keyframes: anim.keyframes.map(kf => ({
                id: kf.id,
                frame: kf.frame,
                interpolation: kf.interpolation,
                state: {
                    ...kf.state,
                    gradientStops: kf.state.gradientStops ? kf.state.gradientStops.map(s => ({ ...s })) : undefined
                }
            }))
        }))
    }

    public record(
        objects: DesignerObject[],
        animations: ObjectAnimation[],
        selectedIds: string[],
        description = 'Action'
    ): void {
        this.past.push({
            objects: this.cloneObjects(objects),
            animations: this.cloneAnimations(animations),
            selectedIds: [...selectedIds],
            description
        })

        if (this.past.length > this.maxHistory) {
            this.past.shift()
        }

        this.future = []
    }

    public canUndo(): boolean {
        return this.past.length > 0
    }

    public canRedo(): boolean {
        return this.future.length > 0
    }

    public undo(
        currentObjects: DesignerObject[],
        currentAnimations: ObjectAnimation[],
        currentSelectedIds: string[]
    ): AnimatorHistoryRecord | null {
        if (!this.canUndo()) return null

        const previous = this.past.pop()!

        this.future.push({
            objects: this.cloneObjects(currentObjects),
            animations: this.cloneAnimations(currentAnimations),
            selectedIds: [...currentSelectedIds],
            description: previous.description
        })

        return {
            objects: this.cloneObjects(previous.objects),
            animations: this.cloneAnimations(previous.animations),
            selectedIds: [...previous.selectedIds],
            description: previous.description
        }
    }

    public redo(
        currentObjects: DesignerObject[],
        currentAnimations: ObjectAnimation[],
        currentSelectedIds: string[]
    ): AnimatorHistoryRecord | null {
        if (!this.canRedo()) return null

        const next = this.future.pop()!

        this.past.push({
            objects: this.cloneObjects(currentObjects),
            animations: this.cloneAnimations(currentAnimations),
            selectedIds: [...currentSelectedIds],
            description: next.description
        })

        return {
            objects: this.cloneObjects(next.objects),
            animations: this.cloneAnimations(next.animations),
            selectedIds: [...next.selectedIds],
            description: next.description
        }
    }

    public clear(): void {
        this.past = []
        this.future = []
    }
}

export interface StudioHistoryRecord {
    clips: AnimationClip[]
    activeClipId: string | null
    selectedIds: string[]
    currentFrame: number
    description: string
    presets?: DesignerPreset[]
}

/**
 * Multi-scene undo/redo manager for SoftAni Animator Studio.
 * Stores sequence snapshots with structural clip cloning so scene switches,
 * clip reorders, duplications, and per-scene edits undo/redo cleanly without
 * cross-scene corruption.
 */
export class StudioHistoryManager {
    private past: StudioHistoryRecord[] = []
    private future: StudioHistoryRecord[] = []
    private maxHistory = 50

    constructor(maxHistory = 50) {
        this.maxHistory = maxHistory
    }

    private cloneClips(clips: AnimationClip[]): AnimationClip[] {
        return clips.map(cloneClip)
    }

    public record(
        clips: AnimationClip[],
        activeClipId: string | null,
        selectedIds: string[],
        currentFrame: number,
        description = 'Action',
        presets?: DesignerPreset[]
    ): void {
        this.past.push({
            clips: this.cloneClips(clips),
            activeClipId,
            selectedIds: [...selectedIds],
            currentFrame,
            description,
            presets: presets ? clonePresets(presets) : undefined
        })

        if (this.past.length > this.maxHistory) {
            this.past.shift()
        }

        this.future = []
    }

    public canUndo(): boolean {
        return this.past.length > 0
    }

    public canRedo(): boolean {
        return this.future.length > 0
    }

    public undo(
        currentClips: AnimationClip[],
        currentActiveClipId: string | null,
        currentSelectedIds: string[],
        currentFrame: number,
        currentPresets?: DesignerPreset[]
    ): StudioHistoryRecord | null {
        if (!this.canUndo()) return null

        const previous = this.past.pop()!

        this.future.push({
            clips: this.cloneClips(currentClips),
            activeClipId: currentActiveClipId,
            selectedIds: [...currentSelectedIds],
            currentFrame,
            description: previous.description,
            presets: currentPresets ? clonePresets(currentPresets) : undefined
        })

        return {
            clips: this.cloneClips(previous.clips),
            activeClipId: previous.activeClipId,
            selectedIds: [...previous.selectedIds],
            currentFrame: previous.currentFrame,
            description: previous.description,
            presets: previous.presets ? clonePresets(previous.presets) : undefined
        }
    }

    public redo(
        currentClips: AnimationClip[],
        currentActiveClipId: string | null,
        currentSelectedIds: string[],
        currentFrame: number,
        currentPresets?: DesignerPreset[]
    ): StudioHistoryRecord | null {
        if (!this.canRedo()) return null

        const next = this.future.pop()!

        this.past.push({
            clips: this.cloneClips(currentClips),
            activeClipId: currentActiveClipId,
            selectedIds: [...currentSelectedIds],
            currentFrame,
            description: next.description,
            presets: currentPresets ? clonePresets(currentPresets) : undefined
        })

        return {
            clips: this.cloneClips(next.clips),
            activeClipId: next.activeClipId,
            selectedIds: [...next.selectedIds],
            currentFrame: next.currentFrame,
            description: next.description,
            presets: next.presets ? clonePresets(next.presets) : undefined
        }
    }

    public clear(): void {
        this.past = []
        this.future = []
    }
}
