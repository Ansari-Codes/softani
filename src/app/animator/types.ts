import type {
    DesignerObject,
    GradientStop,
    PaintMode
} from '@/app/designer/types'

export type Interpolation =
    | 'linear'
    | 'ease-in'
    | 'ease-out'
    | 'ease-in-out'
    | 'hold'

/**
 * Complete snapshot of animatable properties for an object at a keyframe.
 */
export interface ObjectAnimatableState {
    x: number
    y: number
    width: number
    height: number
    rotation: number
    scaleX: number
    scaleY: number
    opacity: number
    visible: boolean
    pivotX?: number
    pivotY?: number
    fillMode: PaintMode
    fill: string
    gradientAngle?: number
    gradientStops?: GradientStop[]
    strokeMode: PaintMode
    stroke: string
    strokeWidth: number
    strokeOpacity?: number
    strokeDash?: string
    strokeLinecap?: 'butt' | 'round' | 'square'
    strokeLinejoin?: 'miter' | 'round' | 'bevel'
    radius: number
    text?: string
    fontSize?: number
    fontFamily?: string
    fontWeight?: string
    textAlign?: 'left' | 'center' | 'right'
}

/**
 * A discrete keyframe capturing the complete object state at a specific frame number,
 * along with its outgoing interpolation mode to the subsequent keyframe.
 */
export interface Keyframe {
    id: string
    frame: number
    state: ObjectAnimatableState
    interpolation: Interpolation
}

/**
 * An animation track for a specific object, holding an ordered list of keyframes.
 */
export interface ObjectAnimation {
    id: string
    objectId: string
    keyframes: Keyframe[]
}

/**
 * Project-wide or scene-wide animation playback and duration settings.
 */
export interface AnimationSettings {
    fps: number
    startFrame: number
    endFrame: number
    totalFrames: number
    loop: boolean
}

export type SceneBackgroundType = 'color' | 'image' | 'transparent'
export type SceneBackgroundFit = 'cover' | 'contain' | 'stretch' | 'native'

export interface SceneBackground {
    type: SceneBackgroundType
    color: string
    imageAssetId?: string
    imageDataUrl?: string
    opacity: number
    fit: SceneBackgroundFit
    /** When false (default), background images exist in world space and move/zoom with the camera. */
    fixedToViewport?: boolean
}

export interface SceneCameraState {
    x: number
    y: number
    zoom: number
    rotation: number
}

export interface CameraKeyframe {
    id: string
    frame: number
    state: SceneCameraState
    interpolation: Interpolation
}

export interface SceneAudioTrack {
    id: string
    assetId: string
    name: string
    volume: number
    muted: boolean
    startOffsetSec: number
    durationSec?: number
}

export interface ProjectAsset {
    id: string
    kind: 'image' | 'audio'
    name: string
    mimeType: string
    dataUrl: string
    width?: number
    height?: number
    durationSec?: number
}

export interface SceneAnimationData {
    startFrame: number
    endFrame: number
    totalFrames: number
    loop: boolean
    tracks: ObjectAnimation[]
    cameraKeyframes: CameraKeyframe[]
}

export interface AnimationScene {
    id: string
    width: number
    height: number
    background: SceneBackground
    objects: DesignerObject[]
    animation: SceneAnimationData
    camera: SceneCameraState
    audio: SceneAudioTrack | null
}

export interface AnimationClip {
    id: string
    name: string
    scene: AnimationScene
    durationFrames: number
    fps: number
    notes?: string
}

export interface AnimationSequence {
    clips: AnimationClip[]
    activeClipId: string | null
    assets: Record<string, ProjectAsset>
}

export interface OnionSkinSettings {
    enabled: boolean
    prevFrames: number
    nextFrames: number
    step: number
    opacity: number
}

export interface ProjectMetadata {
    app: 'SoftAni'
    appVersion: string
    formatVersion: string
    projectName: string
    createdAt: string
    updatedAt: string
    defaultMode: 'designer' | 'animator'
}

/**
 * Timeline filtering modes:
 * - 'all': Display tracks for every animatable object in the scene.
 * - 'selection': Display tracks only for currently selected objects.
 * - 'single': Display track for the active primary selected object.
 */
export type TimelineFilterMode = 'all' | 'selection' | 'single'

export type PlaybackStatus = 'playing' | 'paused' | 'stopped'

export interface AnimatorUIPreferences {
    showLeftPanel: boolean
    showRightPanel: boolean
    showTimeline: boolean
    showClipNavigator: boolean
    clipNavigatorCompact: boolean
    isFullCanvas: boolean
    leftPanelWidth: number
    rightPanelWidth: number
    timelineHeight: number
}
