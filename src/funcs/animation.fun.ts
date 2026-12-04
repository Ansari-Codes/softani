import type { DesignerObject } from '@/app/designer/types'
import type { Keyframe, ObjectAnimatableState, ObjectAnimation } from '@/app/animator/types'
import { applyEasing } from './easing.fun'
import { interpolateAnimatableState } from './interpolation.fun'

/**
 * Extracts a complete animatable state snapshot from a DesignerObject.
 */
export function captureObjectState(object: DesignerObject): ObjectAnimatableState {
    return {
        x: object.x,
        y: object.y,
        width: object.width,
        height: object.height,
        rotation: object.rotation,
        scaleX: object.scaleX,
        scaleY: object.scaleY,
        opacity: object.opacity,
        visible: !object.hidden,
        pivotX: object.pivotX,
        pivotY: object.pivotY,
        fillMode: object.fillMode,
        fill: object.fill,
        gradientAngle: object.gradientAngle,
        gradientStops: object.gradientStops ? object.gradientStops.map(s => ({ ...s })) : undefined,
        strokeMode: object.strokeMode,
        stroke: object.stroke,
        strokeWidth: object.strokeWidth,
        strokeOpacity: object.strokeOpacity,
        strokeDash: object.strokeDash,
        strokeLinecap: object.strokeLinecap,
        strokeLinejoin: object.strokeLinejoin,
        radius: object.radius,
        text: object.text,
        fontSize: object.fontSize,
        fontFamily: object.fontFamily,
        fontWeight: object.fontWeight,
        textAlign: object.textAlign
    }
}

/**
 * Returns a cloned object with animatable properties overridden by the given state snapshot.
 */
export function applyStateToObject(
    object: DesignerObject,
    state: ObjectAnimatableState
): DesignerObject {
    return {
        ...object,
        x: state.x,
        y: state.y,
        width: state.width,
        height: state.height,
        rotation: state.rotation,
        scaleX: state.scaleX,
        scaleY: state.scaleY,
        opacity: state.opacity,
        hidden: !state.visible,
        pivotX: state.pivotX,
        pivotY: state.pivotY,
        fillMode: state.fillMode,
        fill: state.fill,
        gradientAngle: state.gradientAngle,
        gradientStops: state.gradientStops ? state.gradientStops.map(s => ({ ...s })) : undefined,
        strokeMode: state.strokeMode,
        stroke: state.stroke,
        strokeWidth: state.strokeWidth,
        strokeOpacity: state.strokeOpacity,
        strokeDash: state.strokeDash,
        strokeLinecap: state.strokeLinecap,
        strokeLinejoin: state.strokeLinejoin,
        radius: state.radius,
        text: state.text,
        fontSize: state.fontSize,
        fontFamily: state.fontFamily,
        fontWeight: state.fontWeight,
        textAlign: state.textAlign
    }
}

/**
 * Sorts keyframes chronologically by frame number.
 */
export function sortKeyframes(keyframes: Keyframe[]): Keyframe[] {
    return [...keyframes].sort((a, b) => a.frame - b.frame)
}

/**
 * Finds the neighboring keyframes bounding the given frame number.
 */
export function findSurroundingKeyframes(
    keyframes: Keyframe[],
    frame: number
): {
    prev: Keyframe | null
    next: Keyframe | null
    exact: Keyframe | null
} {
    if (!keyframes || keyframes.length === 0) {
        return { prev: null, next: null, exact: null }
    }

    const sorted = sortKeyframes(keyframes)

    const exact = sorted.find(k => k.frame === frame) ?? null
    if (exact) {
        return { prev: exact, next: exact, exact }
    }

    let prev: Keyframe | null = null
    let next: Keyframe | null = null

    for (const kf of sorted) {
        if (kf.frame < frame) {
            prev = kf
        } else if (kf.frame > frame) {
            next = kf
            break
        }
    }

    return { prev, next, exact: null }
}

/**
 * Evaluates an object's keyframe track at an arbitrary frame number.
 */
export function evaluateKeyframesAtFrame(
    keyframes: Keyframe[],
    frame: number,
    defaultState: ObjectAnimatableState
): ObjectAnimatableState {
    if (!keyframes || keyframes.length === 0) {
        return { ...defaultState }
    }

    const sorted = sortKeyframes(keyframes)

    // Before or at the first keyframe
    if (frame <= sorted[0].frame) {
        return { ...sorted[0].state }
    }

    // After or at the last keyframe
    if (frame >= sorted[sorted.length - 1].frame) {
        return { ...sorted[sorted.length - 1].state }
    }

    // Exact match or between two keyframes
    const { prev, next, exact } = findSurroundingKeyframes(sorted, frame)
    if (exact) {
        return { ...exact.state }
    }

    if (!prev && next) return { ...next.state }
    if (prev && !next) return { ...prev.state }
    if (!prev || !next) return { ...defaultState }

    const span = next.frame - prev.frame
    if (span <= 0) return { ...prev.state }

    const rawT = (frame - prev.frame) / span
    const easedT = applyEasing(prev.interpolation, rawT)

    return interpolateAnimatableState(prev.state, next.state, easedT)
}

/**
 * Evaluates a single DesignerObject at a specified frame.
 */
export function evaluateObjectAtFrame(
    object: DesignerObject,
    animation: ObjectAnimation | undefined,
    frame: number
): DesignerObject {
    if (!animation || !animation.keyframes || animation.keyframes.length === 0) {
        return object
    }

    const defaultState = captureObjectState(object)
    const evaluatedState = evaluateKeyframesAtFrame(animation.keyframes, frame, defaultState)
    return applyStateToObject(object, evaluatedState)
}

/**
 * Evaluates all objects in a scene at a specific frame without mutating the base objects.
 * Supports hierarchical group transformations: children inherit parent group translations,
 * rotations, scaling, opacity, and visibility deltas.
 */
export function evaluateSceneAtFrame(
    objects: DesignerObject[],
    animations: ObjectAnimation[],
    frame: number
): DesignerObject[] {
    if (!objects || objects.length === 0) return []
    if (!animations || animations.length === 0) return objects

    const animationMap = new Map<string, ObjectAnimation>()
    for (const anim of animations) {
        animationMap.set(anim.objectId, anim)
    }

    // Step 1: Locally evaluate each object with its own animation track
    const locallyEvaluated = objects.map(obj =>
        evaluateObjectAtFrame(obj, animationMap.get(obj.id), frame)
    )

    const baseMap = new Map<string, DesignerObject>()
    for (const obj of objects) {
        baseMap.set(obj.id, obj)
    }

    const evalMap = new Map<string, DesignerObject>()
    for (const obj of locallyEvaluated) {
        evalMap.set(obj.id, obj)
    }

    // Step 2: Resolve hierarchical transforms.
    // - Objects using explicit `parentId` hierarchy (`parentId !== undefined`) store transforms
    //   and keyframes in local coordinates relative to their parent. World transforms are composed
    //   via matrix multiplication `WorldTransform(parent) * LocalTransform(child)` during rendering,
    //   bounds calculation, and export — so `evaluateSceneAtFrame` must NOT add parent deltas again.
    // - Legacy `groupId`-only objects (`parentId === undefined`) retain world-delta propagation
    //   for backwards compatibility with older `.ffproj` scenes.
    const resolvedMap = new Map<string, DesignerObject>()
    const visiting = new Set<string>()

    function getResolvedObject(id: string): DesignerObject {
        if (resolvedMap.has(id)) {
            return resolvedMap.get(id)!
        }

        const current = evalMap.get(id)
        if (!current) {
            return baseMap.get(id)!
        }

        if (current.parentId !== undefined) {
            resolvedMap.set(id, current)
            return current
        }

        const parentId = current.groupId
        if (!parentId || visiting.has(id)) {
            resolvedMap.set(id, current)
            return current
        }

        visiting.add(id)
        const baseParent = baseMap.get(parentId)
        if (!baseParent) {
            visiting.delete(id)
            resolvedMap.set(id, current)
            return current
        }

        const resolvedParent = getResolvedObject(parentId)
        visiting.delete(id)

        // Delta transform of parent
        const deltaX = resolvedParent.x - baseParent.x
        const deltaY = resolvedParent.y - baseParent.y
        const deltaRot = resolvedParent.rotation - baseParent.rotation
        const scaleFactorX = baseParent.scaleX !== 0 ? resolvedParent.scaleX / baseParent.scaleX : 1
        const scaleFactorY = baseParent.scaleY !== 0 ? resolvedParent.scaleY / baseParent.scaleY : 1

        // Parent pivot in world coordinates
        const parentPivotX = baseParent.x + baseParent.width * (baseParent.pivotX !== undefined ? baseParent.pivotX : 0.5)
        const parentPivotY = baseParent.y + baseParent.height * (baseParent.pivotY !== undefined ? baseParent.pivotY : 0.5)

        // Vector from parent pivot to child position
        const vx = current.x - parentPivotX
        const vy = current.y - parentPivotY

        // Scale relative to parent pivot
        const svx = vx * scaleFactorX
        const svy = vy * scaleFactorY

        // Rotate by parent delta rotation
        let rx = svx
        let ry = svy
        if (deltaRot !== 0) {
            const rad = (deltaRot * Math.PI) / 180
            const cos = Math.cos(rad)
            const sin = Math.sin(rad)
            rx = svx * cos - svy * sin
            ry = svx * sin + svy * cos
        }

        const newX = parentPivotX + deltaX + rx
        const newY = parentPivotY + deltaY + ry
        const newRot = (current.rotation + deltaRot) % 360
        const newScaleX = current.scaleX * scaleFactorX
        const newScaleY = current.scaleY * scaleFactorY
        const newOpacity = Math.max(0, Math.min(1, current.opacity * resolvedParent.opacity))
        const isHidden = current.hidden || resolvedParent.hidden

        const composed: DesignerObject = {
            ...current,
            x: newX,
            y: newY,
            rotation: newRot,
            scaleX: newScaleX,
            scaleY: newScaleY,
            opacity: newOpacity,
            hidden: isHidden
        }

        resolvedMap.set(id, composed)
        return composed
    }

    return objects.map(obj => getResolvedObject(obj.id))
}

/**
 * Inserts or updates a keyframe in a list of keyframes, maintaining chronological order.
 */
export function upsertKeyframe(keyframes: Keyframe[], newKeyframe: Keyframe): Keyframe[] {
    const filtered = keyframes.filter(k => k.frame !== newKeyframe.frame)
    filtered.push(newKeyframe)
    return sortKeyframes(filtered)
}

/**
 * Removes a keyframe by ID.
 */
export function removeKeyframe(keyframes: Keyframe[], keyframeId: string): Keyframe[] {
    return keyframes.filter(k => k.id !== keyframeId)
}

/**
 * Formats a frame number into standard time representation mm:ss (or seconds.frames).
 */
export function formatFrameTime(frame: number, fps: number): string {
    const totalSeconds = Math.floor(frame / fps)
    const subFrames = Math.round(frame % fps)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(subFrames).padStart(2, '0')}`
}

/**
 * Searches across animation tracks (for specified target objects or all objects)
 * to locate the nearest previous or next keyframe relative to currentFrame.
 */
export function findNearestKeyframe(
    animations: ObjectAnimation[],
    targetObjectIds: string[],
    currentFrame: number,
    direction: 'prev' | 'next'
): number | null {
    const relevantTracks = targetObjectIds.length > 0
        ? animations.filter(a => targetObjectIds.includes(a.objectId))
        : animations

    const frames = new Set<number>()
    for (const track of relevantTracks) {
        for (const kf of track.keyframes) {
            if (direction === 'prev' && kf.frame < currentFrame) {
                frames.add(kf.frame)
            } else if (direction === 'next' && kf.frame > currentFrame) {
                frames.add(kf.frame)
            }
        }
    }

    if (frames.size === 0) return null

    const sorted = Array.from(frames).sort((a, b) => a - b)
    if (direction === 'prev') {
        return sorted[sorted.length - 1]
    } else {
        return sorted[0]
    }
}

/**
 * Inspects a property across multiple objects to determine if they all share the same value or have mixed values.
 */
export function getMultiObjectPropertyState<T>(
    objects: DesignerObject[],
    getter: (o: DesignerObject) => T
): { isMixed: boolean; value: T | undefined } {
    if (!objects || objects.length === 0) {
        return { isMixed: false, value: undefined }
    }
    const first = getter(objects[0])
    for (let i = 1; i < objects.length; i += 1) {
        if (getter(objects[i]) !== first) {
            return { isMixed: true, value: undefined }
        }
    }
    return { isMixed: false, value: first }
}
