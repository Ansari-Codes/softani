import type { DesignerObject } from '@/app/designer/types'
import type {
    AnimationClip,
    AnimationScene,
    AnimationSequence,
    AnimationSettings,
    CameraKeyframe,
    ObjectAnimation,
    ProjectAsset,
    SceneBackground,
    SceneCameraState
} from '@/app/animator/types'
import { applyEasing } from './easing.fun'
import { lerp, lerpAngle } from './interpolation.fun'
import {
    cloneDesignerObjects,
    createDefaultCharacterRig,
    createDefaultKeyframes,
    generateUniqueId,
    remapObjectsWithNewIds
} from './object-factory.fun'

export interface CanvasDimensionPreset {
    id: string
    label: string
    width: number
    height: number
}

export const CANVAS_DIMENSION_PRESETS: CanvasDimensionPreset[] = [
    { id: 'classic', label: 'Classic 4:3 (800×600)', width: 800, height: 600 },
    { id: 'hd720', label: 'HD 16:9 (1280×720)', width: 1280, height: 720 },
    { id: 'fhd1080', label: 'Full HD 16:9 (1920×1080)', width: 1920, height: 1080 },
    { id: 'square', label: 'Square 1:1 (1080×1080)', width: 1080, height: 1080 },
    { id: 'vertical', label: 'Vertical 9:16 (1080×1920)', width: 1080, height: 1920 }
]

export function createDefaultBackground(): SceneBackground {
    return {
        type: 'color',
        color: '#FFFFFF',
        opacity: 1,
        fit: 'cover'
    }
}

export function createDefaultCamera(): SceneCameraState {
    return {
        x: 0,
        y: 0,
        zoom: 1,
        rotation: 0
    }
}

export function cloneAnimations(animations: ObjectAnimation[]): ObjectAnimation[] {
    return animations.map(track => ({
        id: track.id,
        objectId: track.objectId,
        keyframes: track.keyframes.map(kf => ({
            id: kf.id,
            frame: kf.frame,
            interpolation: kf.interpolation,
            state: {
                ...kf.state,
                gradientStops: kf.state.gradientStops
                    ? kf.state.gradientStops.map(s => ({ ...s }))
                    : undefined
            }
        }))
    }))
}

export function cloneCameraKeyframes(keyframes: CameraKeyframe[]): CameraKeyframe[] {
    return keyframes.map(kf => ({
        id: kf.id,
        frame: kf.frame,
        interpolation: kf.interpolation,
        state: { ...kf.state }
    }))
}

export function cloneScene(scene: AnimationScene): AnimationScene {
    return {
        id: scene.id,
        width: scene.width,
        height: scene.height,
        background: { ...scene.background },
        objects: cloneDesignerObjects(scene.objects),
        animation: {
            startFrame: scene.animation.startFrame,
            endFrame: scene.animation.endFrame,
            totalFrames: scene.animation.totalFrames,
            loop: scene.animation.loop,
            tracks: cloneAnimations(scene.animation.tracks),
            cameraKeyframes: cloneCameraKeyframes(scene.animation.cameraKeyframes)
        },
        camera: { ...scene.camera },
        audio: scene.audio ? { ...scene.audio } : null
    }
}

export function cloneClip(clip: AnimationClip): AnimationClip {
    return {
        id: clip.id,
        name: clip.name,
        scene: cloneScene(clip.scene),
        durationFrames: clip.durationFrames,
        fps: clip.fps,
        notes: clip.notes
    }
}

export function cloneAssetsMap(assets: Record<string, ProjectAsset>): Record<string, ProjectAsset> {
    const copy: Record<string, ProjectAsset> = {}
    for (const [id, asset] of Object.entries(assets)) {
        copy[id] = { ...asset }
    }
    return copy
}

export function cloneSequence(sequence: AnimationSequence): AnimationSequence {
    return {
        clips: sequence.clips.map(cloneClip),
        activeClipId: sequence.activeClipId,
        assets: cloneAssetsMap(sequence.assets)
    }
}

/**
 * Computes inclusive frame count for a clip (startFrame..endFrame).
 */
export function computeSceneDurationFrames(scene: AnimationScene): number {
    return Math.max(1, scene.animation.endFrame - scene.animation.startFrame + 1)
}

/**
 * Computes clip duration in seconds based on inclusive frames and FPS.
 */
export function computeClipDurationSeconds(clip: AnimationClip): number {
    const frames = computeSceneDurationFrames(clip.scene)
    return frames / Math.max(1, clip.fps)
}

/**
 * Creates a clean empty AnimationScene with independent collections.
 */
export function createEmptyScene(options?: {
    id?: string
    width?: number
    height?: number
    background?: Partial<SceneBackground>
    startFrame?: number
    endFrame?: number
    totalFrames?: number
    loop?: boolean
    objects?: DesignerObject[]
    tracks?: ObjectAnimation[]
    camera?: Partial<SceneCameraState>
    cameraKeyframes?: CameraKeyframe[]
}): AnimationScene {
    const startFrame = options?.startFrame ?? 0
    const endFrame = Math.max(startFrame, options?.endFrame ?? 60)
    const totalFrames = Math.max(endFrame, options?.totalFrames ?? endFrame)

    return {
        id: options?.id ?? generateUniqueId('scene'),
        width: Math.max(100, options?.width ?? 800),
        height: Math.max(100, options?.height ?? 600),
        background: {
            ...createDefaultBackground(),
            ...options?.background
        },
        objects: options?.objects ? cloneDesignerObjects(options.objects) : [],
        animation: {
            startFrame,
            endFrame,
            totalFrames,
            loop: options?.loop ?? true,
            tracks: options?.tracks ? cloneAnimations(options.tracks) : [],
            cameraKeyframes: options?.cameraKeyframes ? cloneCameraKeyframes(options.cameraKeyframes) : []
        },
        camera: {
            ...createDefaultCamera(),
            ...options?.camera
        },
        audio: null
    }
}

/**
 * Creates an AnimationClip wrapping a scene.
 */
export function createClip(
    name: string,
    scene: AnimationScene = createEmptyScene(),
    fps = 24,
    id?: string
): AnimationClip {
    const cleanFps = Math.max(1, Math.min(120, Math.round(fps)))
    return {
        id: id ?? generateUniqueId('clip'),
        name,
        scene,
        durationFrames: computeSceneDurationFrames(scene),
        fps: cleanFps
    }
}

/**
 * Synchronizes clip.durationFrames and totalFrames with scene start/end frames.
 */
export function syncClipMetadata(clip: AnimationClip): AnimationClip {
    const start = Math.max(0, Math.round(clip.scene.animation.startFrame))
    const end = Math.max(start, Math.round(clip.scene.animation.endFrame))
    const maxKfFrame = getMaxKeyframeFrame(clip.scene)
    const totalFrames = Math.max(end, maxKfFrame, clip.scene.animation.totalFrames)

    return {
        ...clip,
        durationFrames: Math.max(1, end - start + 1),
        scene: {
            ...clip.scene,
            animation: {
                ...clip.scene.animation,
                startFrame: start,
                endFrame: end,
                totalFrames
            }
        }
    }
}

/**
 * Returns the maximum frame number present in any object or camera keyframe of a scene.
 */
export function getMaxKeyframeFrame(scene: AnimationScene): number {
    let maxFrame = 0
    for (const track of scene.animation.tracks) {
        for (const kf of track.keyframes) {
            if (kf.frame > maxFrame) maxFrame = kf.frame
        }
    }
    for (const kf of scene.animation.cameraKeyframes) {
        if (kf.frame > maxFrame) maxFrame = kf.frame
    }
    return maxFrame
}

/**
 * Counts how many keyframes in a scene lie outside the active [startFrame, endFrame] range.
 */
export function countOutOfRangeKeyframes(scene: AnimationScene): number {
    const { startFrame, endFrame } = scene.animation
    let count = 0
    for (const track of scene.animation.tracks) {
        for (const kf of track.keyframes) {
            if (kf.frame < startFrame || kf.frame > endFrame) count += 1
        }
    }
    for (const kf of scene.animation.cameraKeyframes) {
        if (kf.frame < startFrame || kf.frame > endFrame) count += 1
    }
    return count
}

/**
 * Creates a completely independent duplicate of a clip, remapping every scene, object,
 * group, relativeTo, anchor, track, keyframe, and camera keyframe ID.
 */
export function duplicateClipIndependent(
    source: AnimationClip,
    existingNames: string[] = []
): AnimationClip {
    const { objects: remappedObjects, idMap } = remapObjectsWithNewIds(source.scene.objects)

    const remappedTracks: ObjectAnimation[] = source.scene.animation.tracks
        .filter(track => idMap.has(track.objectId))
        .map(track => {
            const nextObjectId = idMap.get(track.objectId)!
            return {
                id: generateUniqueId('anim'),
                objectId: nextObjectId,
                keyframes: track.keyframes.map(kf => ({
                    id: generateUniqueId('kf'),
                    frame: kf.frame,
                    interpolation: kf.interpolation,
                    state: {
                        ...kf.state,
                        gradientStops: kf.state.gradientStops
                            ? kf.state.gradientStops.map(s => ({ ...s }))
                            : undefined
                    }
                }))
            }
        })

    const remappedCameraKfs: CameraKeyframe[] = source.scene.animation.cameraKeyframes.map(kf => ({
        id: generateUniqueId('camkf'),
        frame: kf.frame,
        interpolation: kf.interpolation,
        state: { ...kf.state }
    }))

    const newScene: AnimationScene = {
        id: generateUniqueId('scene'),
        width: source.scene.width,
        height: source.scene.height,
        background: { ...source.scene.background },
        objects: remappedObjects,
        animation: {
            startFrame: source.scene.animation.startFrame,
            endFrame: source.scene.animation.endFrame,
            totalFrames: source.scene.animation.totalFrames,
            loop: source.scene.animation.loop,
            tracks: remappedTracks,
            cameraKeyframes: remappedCameraKfs
        },
        camera: { ...source.scene.camera },
        audio: source.scene.audio
            ? { ...source.scene.audio, id: generateUniqueId('audio_track') }
            : null
    }

    const baseCopyName = `${source.name} Copy`
    let finalName = baseCopyName
    let suffix = 2
    while (existingNames.includes(finalName)) {
        finalName = `${baseCopyName} ${suffix}`
        suffix += 1
    }

    return {
        id: generateUniqueId('clip'),
        name: finalName,
        scene: newScene,
        durationFrames: computeSceneDurationFrames(newScene),
        fps: source.fps,
        notes: source.notes
    }
}

/**
 * Evaluates scene camera state at an arbitrary frame using keyframe interpolation.
 */
export function evaluateCameraAtFrame(
    baseCamera: SceneCameraState,
    keyframes: CameraKeyframe[],
    frame: number
): SceneCameraState {
    if (!keyframes || keyframes.length === 0) {
        return { ...baseCamera }
    }

    const sorted = [...keyframes].sort((a, b) => a.frame - b.frame)

    if (frame <= sorted[0].frame) {
        return { ...sorted[0].state }
    }
    if (frame >= sorted[sorted.length - 1].frame) {
        return { ...sorted[sorted.length - 1].state }
    }

    const exact = sorted.find(k => k.frame === frame)
    if (exact) {
        return { ...exact.state }
    }

    let prev = sorted[0]
    let next = sorted[sorted.length - 1]
    for (let i = 0; i < sorted.length - 1; i += 1) {
        if (sorted[i].frame < frame && sorted[i + 1].frame > frame) {
            prev = sorted[i]
            next = sorted[i + 1]
            break
        }
    }

    const span = next.frame - prev.frame
    if (span <= 0) return { ...prev.state }

    const rawT = (frame - prev.frame) / span
    const t = applyEasing(prev.interpolation, rawT)

    return {
        x: lerp(prev.state.x, next.state.x, t),
        y: lerp(prev.state.y, next.state.y, t),
        zoom: Math.max(0.05, lerp(prev.state.zoom, next.state.zoom, t)),
        rotation: lerpAngle(prev.state.rotation, next.state.rotation, t)
    }
}

export function upsertCameraKeyframe(
    keyframes: CameraKeyframe[],
    newKeyframe: CameraKeyframe
): CameraKeyframe[] {
    const filtered = keyframes.filter(k => k.frame !== newKeyframe.frame)
    filtered.push(newKeyframe)
    return filtered.sort((a, b) => a.frame - b.frame)
}

export function removeCameraKeyframe(
    keyframes: CameraKeyframe[],
    keyframeId: string
): CameraKeyframe[] {
    return keyframes.filter(k => k.id !== keyframeId)
}

export interface SequenceClipTimingEntry {
    clipId: string
    clipIndex: number
    startSec: number
    endSec: number
    durationSec: number
    globalStartFrame: number
    globalEndFrame: number
    frameCount: number
    localStartFrame: number
    localEndFrame: number
    fps: number
}

export interface SequenceTimingSummary {
    totalDurationSec: number
    totalFrames: number
    entries: SequenceClipTimingEntry[]
}

/**
 * Computes sequential timing layout across all ordered clips.
 */
export function computeSequenceTiming(clips: AnimationClip[]): SequenceTimingSummary {
    const entries: SequenceClipTimingEntry[] = []
    let cursorSec = 0
    let cursorFrame = 0

    for (let i = 0; i < clips.length; i += 1) {
        const clip = clips[i]
        const localStart = clip.scene.animation.startFrame
        const localEnd = Math.max(localStart, clip.scene.animation.endFrame)
        const frameCount = Math.max(1, localEnd - localStart + 1)
        const fps = Math.max(1, clip.fps)
        const durationSec = frameCount / fps

        entries.push({
            clipId: clip.id,
            clipIndex: i,
            startSec: cursorSec,
            endSec: cursorSec + durationSec,
            durationSec,
            globalStartFrame: cursorFrame,
            globalEndFrame: cursorFrame + frameCount - 1,
            frameCount,
            localStartFrame: localStart,
            localEndFrame: localEnd,
            fps
        })

        cursorSec += durationSec
        cursorFrame += frameCount
    }

    return {
        totalDurationSec: cursorSec,
        totalFrames: cursorFrame,
        entries
    }
}

/**
 * Resolves a continuous sequence playback timestamp (in seconds) to the exact active clip
 * and its local frame without bleeding across clip boundaries.
 */
export function resolveSequenceAtTime(
    clips: AnimationClip[],
    elapsedSec: number
): {
    clipIndex: number
    clip: AnimationClip
    localFrame: number
    clampedElapsedSec: number
    finished: boolean
} | null {
    if (clips.length === 0) return null

    const timing = computeSequenceTiming(clips)
    if (timing.entries.length === 0 || timing.totalDurationSec <= 0) {
        return {
            clipIndex: 0,
            clip: clips[0],
            localFrame: clips[0].scene.animation.startFrame,
            clampedElapsedSec: 0,
            finished: false
        }
    }

    if (elapsedSec >= timing.totalDurationSec) {
        const lastEntry = timing.entries[timing.entries.length - 1]
        const lastClip = clips[lastEntry.clipIndex]
        return {
            clipIndex: lastEntry.clipIndex,
            clip: lastClip,
            localFrame: lastEntry.localEndFrame,
            clampedElapsedSec: timing.totalDurationSec,
            finished: true
        }
    }

    const safeTime = Math.max(0, elapsedSec)
    for (const entry of timing.entries) {
        if (safeTime < entry.endSec) {
            const localElapsed = Math.max(0, safeTime - entry.startSec)
            const offsetFrame = Math.min(
                entry.frameCount - 1,
                Math.floor(localElapsed * entry.fps)
            )
            return {
                clipIndex: entry.clipIndex,
                clip: clips[entry.clipIndex],
                localFrame: entry.localStartFrame + offsetFrame,
                clampedElapsedSec: safeTime,
                finished: false
            }
        }
    }

    const lastEntry = timing.entries[timing.entries.length - 1]
    return {
        clipIndex: lastEntry.clipIndex,
        clip: clips[lastEntry.clipIndex],
        localFrame: lastEntry.localEndFrame,
        clampedElapsedSec: timing.totalDurationSec,
        finished: true
    }
}

/**
 * Resolves a discrete 0-based global sequence frame index to the owning clip and local frame.
 */
export function resolveSequenceAtGlobalFrame(
    clips: AnimationClip[],
    globalFrameIndex: number
): { clipIndex: number; clip: AnimationClip; localFrame: number } | null {
    if (clips.length === 0) return null
    const timing = computeSequenceTiming(clips)
    const clamped = Math.max(0, Math.min(Math.max(0, timing.totalFrames - 1), Math.round(globalFrameIndex)))

    for (const entry of timing.entries) {
        if (clamped >= entry.globalStartFrame && clamped <= entry.globalEndFrame) {
            return {
                clipIndex: entry.clipIndex,
                clip: clips[entry.clipIndex],
                localFrame: entry.localStartFrame + (clamped - entry.globalStartFrame)
            }
        }
    }

    const last = timing.entries[timing.entries.length - 1]
    return {
        clipIndex: last.clipIndex,
        clip: clips[last.clipIndex],
        localFrame: last.localEndFrame
    }
}

/**
 * Builds an initial AnimationSequence from optional initial objects/animations/settings.
 */
export function createDefaultSequence(
    initialObjects?: DesignerObject[],
    initialAnimations?: ObjectAnimation[],
    initialSettings?: AnimationSettings
): AnimationSequence {
    const hasInitialObjs = Boolean(initialObjects && initialObjects.length > 0)
    const objects = hasInitialObjs ? cloneDesignerObjects(initialObjects!) : createDefaultCharacterRig()
    const tracks = initialAnimations && initialAnimations.length > 0
        ? cloneAnimations(initialAnimations)
        : (hasInitialObjs ? [] : createDefaultKeyframes(objects))

    const scene = createEmptyScene({
        objects,
        tracks,
        startFrame: initialSettings?.startFrame ?? 0,
        endFrame: initialSettings?.endFrame ?? 60,
        totalFrames: initialSettings?.totalFrames ?? 60,
        loop: initialSettings?.loop ?? true
    })

    const firstClip = createClip(hasInitialObjs ? 'Scene 1' : 'Opening', scene, initialSettings?.fps ?? 24)

    return {
        clips: [firstClip],
        activeClipId: firstClip.id,
        assets: {}
    }
}

/**
 * Migrates a legacy single-scene SoftAni project (v1/v2) into a 1-clip AnimationSequence,
 * preserving all object IDs, hierarchy, keyframes, settings, dimensions, background, and camera.
 */
export function migrateLegacyProjectToSequence(legacy: {
    objects: DesignerObject[]
    animations?: ObjectAnimation[]
    animationSettings?: AnimationSettings
    width?: number
    height?: number
    background?: Partial<SceneBackground>
    camera?: Partial<SceneCameraState>
    cameraKeyframes?: CameraKeyframe[]
    clipName?: string
    assets?: Record<string, ProjectAsset>
}): AnimationSequence {
    const startFrame = legacy.animationSettings?.startFrame ?? 0
    const endFrame = legacy.animationSettings?.endFrame ?? 60
    const totalFrames = Math.max(endFrame, legacy.animationSettings?.totalFrames ?? endFrame)
    const fps = legacy.animationSettings?.fps ?? 24

    const scene = createEmptyScene({
        width: legacy.width ?? 800,
        height: legacy.height ?? 600,
        background: legacy.background,
        objects: legacy.objects,
        tracks: legacy.animations ?? [],
        startFrame,
        endFrame,
        totalFrames,
        loop: legacy.animationSettings?.loop ?? true,
        camera: legacy.camera,
        cameraKeyframes: legacy.cameraKeyframes
    })

    const clip = createClip(legacy.clipName || 'Scene 1', scene, fps)

    return {
        clips: [clip],
        activeClipId: clip.id,
        assets: legacy.assets ? cloneAssetsMap(legacy.assets) : {}
    }
}
