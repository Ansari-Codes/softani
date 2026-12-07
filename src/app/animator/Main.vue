<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CompAnimatorMenuBar from './comps/CompAnimatorMenuBar.vue'
import CompAnimatorToolbar from './comps/CompAnimatorToolbar.vue'
import CompClipNavigator from './comps/CompClipNavigator.vue'
import CompAnimatorTimeline from './comps/CompAnimatorTimeline.vue'
import CompAnimatorProperties from './comps/CompAnimatorProperties.vue'
import CompAnimationSettingsModal from './comps/CompAnimationSettingsModal.vue'
import CompAnimationExportModal, { type AnimationExportOptions } from './comps/CompAnimationExportModal.vue'
import CompAnimatorShortcutsModal from './comps/CompAnimatorShortcutsModal.vue'
import CompContextMenu, { type ContextMenuItem } from '@/comps/CompContextMenu.vue'
import CompAddObjectDialog from '@/app/designer/comps/CompAddObjectDialog.vue'
import CompApplyPresetModal from '@/app/designer/comps/CompApplyPresetModal.vue'
import CompCanvas, { type OnionSkinLayer } from '@/app/designer/comps/CompCanvas.vue'
import CompObjectTree from '@/app/designer/comps/CompObjectTree.vue'

import type {
    AddObjectKind,
    AnchorType,
    BoundingBox,
    DesignerObject,
    DesignerPreset,
    DraftPath,
    Interaction,
    PathAnchor,
    PathQuality,
    Point,
    Tool
} from '@/app/designer/types'
import type {
    AnimationClip,
    AnimationScene,
    AnimationSequence,
    AnimationSettings,
    AnimatorUIPreferences,
    CameraKeyframe,
    Interpolation,
    Keyframe,
    ObjectAnimatableState,
    ObjectAnimation,
    ProjectAsset,
    SceneCameraState,
    TimelineFilterMode
} from './types'

import {
    applyPresetWithMapping,
    clonePresets,
    createPresetFromSelection,
    instantiatePresetAsNewObjects
} from '@/funcs/preset.fun'

import {
    applyStateToObject,
    captureObjectState,
    evaluateSceneAtFrame,
    findNearestKeyframe,
    removeKeyframe,
    sortKeyframes,
    upsertKeyframe
} from '@/funcs/animation.fun'
import {
    computeMultiBounds,
    normalizePathAnchors,
    screenToSceneWorld,
    screenToWorld
} from '@/funcs/geometry.fun'
import {
    applyCollectiveWorldMatrixDelta,
    applyCollectiveWorldTranslation,
    decomposeMatrixToTransform,
    filterTopMostSelectedIds,
    getLocalMatrix,
    getObjectParentId,
    getWorldMatrix,
    IDENTITY_MATRIX,
    invertMatrix,
    isAncestorLocked,
    isMatrixInvertible,
    makeWorldRotationMatrixAround,
    makeWorldScaleMatrixAround,
    migrateLegacyGroupsToHierarchy,
    multiplyMatrices,
    reparentObjectPreserveWorld,
    transformPoint,
    wouldCreateCycle
} from '@/funcs/hierarchy.fun'
import { optimizeFreeformPath } from '@/funcs/optimization.fun'
import {
    createObjectFromAddKind,
    generateUniqueId,
    getDescendantIds,
    makeDesignerObject,
    remapObjectsWithNewIds
} from '@/funcs/object-factory.fun'
import {
    cloneClip,
    computeClipDurationSeconds,
    createClip,
    createDefaultCamera,
    createDefaultSequence,
    createEmptyScene,
    duplicateClipIndependent,
    evaluateCameraAtFrame,
    getMaxKeyframeFrame,
    removeCameraKeyframe,
    syncClipMetadata,
    upsertCameraKeyframe
} from '@/funcs/scene.fun'

import { AnimationPlaybackController, SequencePlaybackController } from '@/utils/playback.util'
import { recordClipsToWebM, renderSceneFrameToPngBlob } from '@/utils/render-animation.util'
import { downloadBlob, exportStudioProjectArchive } from '@/utils/export.util'
import {
    parseObjectImportFile,
    parseProjectJson,
    parseSvgFile,
    readAudioFileAsAsset,
    readImageFileAsAsset
} from '@/utils/import.util'
import { StudioHistoryManager } from '@/utils/history.util'

const props = withDefaults(defineProps<{
    isActive?: boolean
}>(), {
    isActive: true
})

const emit = defineEmits<{
    'switch-mode': [mode: 'welcome' | 'designer' | 'animator']
}>()

// --- Persisted Workspace UI Preferences (never stored inside scene files) ---
const UI_PREFS_STORAGE_KEY = 'softani.animator.uiPrefs.v1'
const DEFAULT_UI_PREFS: AnimatorUIPreferences = {
    showLeftPanel: true,
    showRightPanel: true,
    showTimeline: true,
    showClipNavigator: true,
    clipNavigatorCompact: false,
    isFullCanvas: false,
    leftPanelWidth: 248,
    rightPanelWidth: 272,
    timelineHeight: 196
}

function loadUiPrefs(): AnimatorUIPreferences {
    try {
        const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY)
        if (!raw) return { ...DEFAULT_UI_PREFS }
        const parsed = JSON.parse(raw) as Partial<AnimatorUIPreferences>
        return {
            ...DEFAULT_UI_PREFS,
            ...parsed,
            leftPanelWidth: Math.min(380, Math.max(180, Number(parsed.leftPanelWidth) || DEFAULT_UI_PREFS.leftPanelWidth)),
            rightPanelWidth: Math.min(420, Math.max(220, Number(parsed.rightPanelWidth) || DEFAULT_UI_PREFS.rightPanelWidth)),
            timelineHeight: Math.min(380, Math.max(130, Number(parsed.timelineHeight) || DEFAULT_UI_PREFS.timelineHeight))
        }
    } catch {
        return { ...DEFAULT_UI_PREFS }
    }
}

const uiPrefs = ref<AnimatorUIPreferences>(loadUiPrefs())
watch(uiPrefs, val => {
    try {
        window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(val))
    } catch {
        // Ignore storage quota / private mode errors
    }
}, { deep: true })

// --- Project Presets (Existing DesignerPreset system integrated into Animator) ---
const presets = ref<DesignerPreset[]>([])
const isApplyPresetModalOpen = ref(false)
const activePresetForApply = ref<DesignerPreset | null>(null)

const inspectorTab = ref<'object' | 'scene'>('object')

// --- Independent Animator Sequence State (Single Source of Truth) ---
const projectName = ref('Multi-Scene Studio')
const sequence = ref<AnimationSequence>(createDefaultSequence())
const notice = ref('')
const currentFrame = ref(
    sequence.value.clips.find(c => c.id === sequence.value.activeClipId)?.scene.animation.startFrame
    ?? sequence.value.clips[0]?.scene.animation.startFrame
    ?? 0
)

const isPlaying = ref(false)
const isSequencePlaying = ref(false)
const selectedIds = ref<string[]>([])
const selectedKeyframeId = ref<string | null>(null)
const selectedCameraKeyframeId = ref<string | null>(null)
const timelineFilterMode = ref<TimelineFilterMode>('selection')

// Studio tool & view toggles
const activeTool = ref<Tool>('select')
const freeformQuality = ref<PathQuality>('balanced')
const draft = ref<DraftPath | null>(null)
const marqueeBox = ref<BoundingBox | null>(null)
const marqueeStart = ref<Point | null>(null)
const cameraViewEnabled = ref(true)
const onionSkinEnabled = ref(false)
const autoKeyEnabled = ref(false)

// Copy/paste pose clipboard (keyframe states keyed by objectId)
const poseClipboard = ref<Array<{ objectId: string; state: ObjectAnimatableState }>>([])

// Viewport state
const zoom = ref(1)
const offset = ref<Point>({ x: 0, y: 0 })
const activeInteraction = ref<Interaction>(null)
const spacePressed = ref(false)
const dragStartPointer = ref<Point>({ x: 0, y: 0 })
const dragStartOffset = ref<Point>({ x: 0, y: 0 })
const dragStartObjectStates = ref<Map<string, DesignerObject>>(new Map())
const dragStartSnapshot = ref<DesignerObject[]>([])
const dragTopMostIds = ref<string[]>([])
const dragStartBounds = ref<BoundingBox | null>(null)
const dragStartAngle = ref(0)
const dragRotateCenter = ref<Point>({ x: 0, y: 0 })
const dragHandle = ref<string | null>(null)
const dragDidMutate = ref(false)
const preDragHistoryClips = ref<AnimationClip[] | null>(null)

// Modals & Hidden File Inputs
const isAddDialogOpen = ref(false)
const isSettingsModalOpen = ref(false)
const isExportModalOpen = ref(false)
const isShortcutsModalOpen = ref(false)

const isExporting = ref(false)
const exportProgress = ref(0)
const exportStatus = ref('')

const projectFileInput = ref<HTMLInputElement | null>(null)
const svgFileInput = ref<HTMLInputElement | null>(null)
const imageObjectFileInput = ref<HTMLInputElement | null>(null)
const ffobjFileInput = ref<HTMLInputElement | null>(null)
const bgImageFileInput = ref<HTMLInputElement | null>(null)
const audioFileInput = ref<HTMLInputElement | null>(null)
const canvasCompRef = ref<{ getCanvasElement: () => HTMLElement | null } | null>(null)

// --- Derived Active Clip / Scene Accessors ---
const activeClip = computed<AnimationClip>(() => {
    const found = sequence.value.clips.find(c => c.id === sequence.value.activeClipId)
    return found ?? sequence.value.clips[0]
})

const activeScene = computed<AnimationScene>(() => activeClip.value.scene)
const objects = computed<DesignerObject[]>(() => activeScene.value.objects)
const animations = computed<ObjectAnimation[]>(() => activeScene.value.animation.tracks)
const cameraKeyframes = computed<CameraKeyframe[]>(() => activeScene.value.animation.cameraKeyframes)

const settings = computed<AnimationSettings>(() => ({
    fps: activeClip.value.fps,
    startFrame: activeScene.value.animation.startFrame,
    endFrame: activeScene.value.animation.endFrame,
    totalFrames: activeScene.value.animation.totalFrames,
    loop: activeScene.value.animation.loop
}))

// --- History Manager ---
const history = new StudioHistoryManager(50)
const canUndo = ref(false)
const canRedo = ref(false)

function syncHistoryState() {
    canUndo.value = history.canUndo()
    canRedo.value = history.canRedo()
}

function pushHistory(description = 'Edit') {
    history.record(
        sequence.value.clips,
        sequence.value.activeClipId,
        selectedIds.value,
        currentFrame.value,
        description,
        clonePresets(presets.value)
    )
    syncHistoryState()
}

// --- Notice Toast ---
let noticeTimer: number | null = null
function showNotice(text: string) {
    notice.value = text
    if (noticeTimer) window.clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => {
        notice.value = ''
    }, 2500)
}

// --- Active Scene Mutation Helpers (Never Mutates Inactive Scenes) ---
function updateClipById(clipId: string, updater: (clip: AnimationClip) => AnimationClip) {
    sequence.value = {
        ...sequence.value,
        clips: sequence.value.clips.map(c => (c.id === clipId ? syncClipMetadata(updater(c)) : c))
    }
}

function updateActiveClip(updater: (clip: AnimationClip) => AnimationClip) {
    updateClipById(activeClip.value.id, updater)
}

function updateActiveScene(updater: (scene: AnimationScene) => AnimationScene) {
    updateActiveClip(clip => ({
        ...clip,
        scene: updater(clip.scene)
    }))
}

function registerAsset(asset: ProjectAsset) {
    sequence.value = {
        ...sequence.value,
        assets: {
            ...sequence.value.assets,
            [asset.id]: asset
        }
    }
}

// --- Unkeyed Staging Map for Previewing Edits Between Keyframes ---
const unkeyedOverrides = ref<Map<string, ObjectAnimatableState>>(new Map())

watch(currentFrame, () => {
    if (unkeyedOverrides.value.size > 0) {
        unkeyedOverrides.value.clear()
    }
})

// --- Scene Evaluation at Current Playhead ---
const evaluatedObjects = computed(() => {
    const baseEvaluated = evaluateSceneAtFrame(objects.value, animations.value, currentFrame.value)
    if (unkeyedOverrides.value.size === 0) return baseEvaluated

    return baseEvaluated.map(obj => {
        const override = unkeyedOverrides.value.get(obj.id)
        return override ? applyStateToObject(obj, override) : obj
    })
})

const sceneHasHierarchy = computed(() =>
    evaluatedObjects.value.some(o => o.parentId !== undefined)
)

function isParentGroupHidden(obj: DesignerObject, all: DesignerObject[]): boolean {
    let parentId = obj.parentId ?? obj.groupId
    const visited = new Set<string>([obj.id])
    while (parentId && !visited.has(parentId)) {
        visited.add(parentId)
        const parent = all.find(o => o.id === parentId)
        if (!parent) break
        if (parent.hidden) return true
        parentId = parent.parentId ?? parent.groupId
    }
    return false
}

const visibleEvaluatedObjects = computed(() =>
    evaluatedObjects.value.filter(
        obj => !obj.hidden && obj.kind !== 'group' && !isParentGroupHidden(obj, evaluatedObjects.value)
    )
)

const evaluatedCamera = computed<SceneCameraState>(() =>
    evaluateCameraAtFrame(activeScene.value.camera, cameraKeyframes.value, currentFrame.value)
)

const onionSkinLayers = computed<OnionSkinLayer[]>(() => {
    if (!onionSkinEnabled.value || isPlaying.value || isSequencePlaying.value) return []
    const layers: OnionSkinLayer[] = []
    const start = activeScene.value.animation.startFrame
    const end = activeScene.value.animation.endFrame
    const prevFrame = currentFrame.value - 2
    const nextFrame = currentFrame.value + 2

    if (prevFrame >= start) {
        const evaluatedPrev = evaluateSceneAtFrame(objects.value, animations.value, prevFrame)
        layers.push({ frame: prevFrame, tint: '#3B82F6', opacity: 0.35, objects: evaluatedPrev })
    }
    if (nextFrame <= end) {
        const evaluatedNext = evaluateSceneAtFrame(objects.value, animations.value, nextFrame)
        layers.push({ frame: nextFrame, tint: '#A855F7', opacity: 0.3, objects: evaluatedNext })
    }
    return layers
})

const selectedObject = computed(() =>
    selectedIds.value.length === 1
        ? evaluatedObjects.value.find(o => o.id === selectedIds.value[0]) ?? null
        : null
)

const selectedObjects = computed(() =>
    evaluatedObjects.value.filter(o => selectedIds.value.includes(o.id))
)

const selectionBounds = computed(() => {
    if (selectedIds.value.length === 0) return null
    return computeMultiBounds(selectedObjects.value, evaluatedObjects.value, sceneHasHierarchy.value)
})

const hasKeyframeAtCurrentFrame = computed(() => {
    if (selectedIds.value.length === 0) return false
    return selectedIds.value.some(id => {
        const track = animations.value.find(a => a.objectId === id)
        return track ? track.keyframes.some(k => k.frame === currentFrame.value) : false
    })
})

const activeKeyframe = computed<Keyframe | null>(() => {
    if (selectedIds.value.length === 0) return null
    const primaryId = selectedIds.value[0]
    const track = animations.value.find(a => a.objectId === primaryId)
    if (!track) return null

    if (selectedKeyframeId.value) {
        const found = track.keyframes.find(k => k.id === selectedKeyframeId.value)
        if (found) return found
    }
    return track.keyframes.find(k => k.frame === currentFrame.value) ?? null
})

const hasCameraKeyframeAtCurrentFrame = computed(() =>
    cameraKeyframes.value.some(k => k.frame === currentFrame.value)
)

const activeCameraKeyframe = computed<CameraKeyframe | null>(() => {
    if (selectedCameraKeyframeId.value) {
        const found = cameraKeyframes.value.find(k => k.id === selectedCameraKeyframeId.value)
        if (found) return found
    }
    return cameraKeyframes.value.find(k => k.frame === currentFrame.value) ?? null
})

// --- Audio Synchronization ---
let sceneAudioEl: HTMLAudioElement | null = null
let loadedAudioAssetId: string | null = null

function ensureAudioElement(): HTMLAudioElement {
    if (!sceneAudioEl) {
        sceneAudioEl = new Audio()
    }
    return sceneAudioEl
}

function stopAudioPlayback() {
    if (sceneAudioEl) {
        sceneAudioEl.pause()
    }
}

function syncAudioSourceAndPosition(shouldPlay: boolean) {
    const audioTrack = activeScene.value.audio
    if (!audioTrack) {
        stopAudioPlayback()
        loadedAudioAssetId = null
        return
    }
    const asset = sequence.value.assets[audioTrack.assetId]
    if (!asset?.dataUrl) {
        stopAudioPlayback()
        return
    }

    const el = ensureAudioElement()
    if (loadedAudioAssetId !== asset.id) {
        el.src = asset.dataUrl
        loadedAudioAssetId = asset.id
    }
    el.volume = Math.max(0, Math.min(1, audioTrack.volume))
    el.muted = Boolean(audioTrack.muted)

    const localTimeSec = Math.max(
        0,
        (currentFrame.value - activeScene.value.animation.startFrame) / Math.max(1, activeClip.value.fps) +
        (audioTrack.startOffsetSec || 0)
    )

    if (Math.abs(el.currentTime - localTimeSec) > 0.15) {
        try {
            el.currentTime = localTimeSec
        } catch {
            // Audio metadata may not be ready yet
        }
    }

    if (shouldPlay && !audioTrack.muted) {
        if (el.paused) {
            el.play().catch(() => {})
        }
    } else if (!el.paused) {
        el.pause()
    }
}

// --- Playback Controllers ---
let playbackController: AnimationPlaybackController | null = null
let sequencePlaybackController: SequencePlaybackController | null = null

onMounted(() => {
    playbackController = new AnimationPlaybackController(settings.value, {
        onFrame: (frame: number) => {
            currentFrame.value = frame
            syncAudioSourceAndPosition(playbackController?.getIsPlaying() ?? false)
        },
        onStateChange: (playing: boolean) => {
            isPlaying.value = playing
            if (playing) {
                syncAudioSourceAndPosition(true)
            } else if (!isSequencePlaying.value) {
                stopAudioPlayback()
            }
        }
    })

    sequencePlaybackController = new SequencePlaybackController(sequence.value.clips, {
        onStep: step => {
            if (sequence.value.activeClipId !== step.clipId) {
                switchClipInternal(step.clipId, step.localFrame)
            } else {
                currentFrame.value = step.localFrame
            }
            syncAudioSourceAndPosition(sequencePlaybackController?.getIsPlaying() ?? false)
        },
        onStateChange: playing => {
            isSequencePlaying.value = playing
            isPlaying.value = playing
            if (playing) {
                syncAudioSourceAndPosition(true)
            } else {
                stopAudioPlayback()
            }
        }
    }, false)

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    centerCanvasView()
})

onBeforeUnmount(() => {
    playbackController?.destroy()
    playbackController = null
    sequencePlaybackController?.destroy()
    sequencePlaybackController = null
    stopAudioPlayback()
    sceneAudioEl = null
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('keyup', handleKeyUp)
})

watch(settings, newSettings => {
    playbackController?.updateSettings(newSettings)
}, { deep: true })

watch(() => sequence.value.clips, newClips => {
    sequencePlaybackController?.updateClips(newClips)
}, { deep: true })

watch(() => props.isActive, active => {
    if (!active) {
        stopAnyPlayback()
        spacePressed.value = false
    } else {
        nextTick(() => centerCanvasView())
    }
})

// Re-fit canvas gracefully when panel toggles change available viewport space
watch(
    () => [
        uiPrefs.value.showLeftPanel,
        uiPrefs.value.showRightPanel,
        uiPrefs.value.showTimeline,
        uiPrefs.value.showClipNavigator,
        uiPrefs.value.clipNavigatorCompact,
        uiPrefs.value.isFullCanvas
    ],
    () => {
        nextTick(() => centerCanvasView())
    }
)

// --- Playback & Navigation ---
function stopAnyPlayback() {
    playbackController?.pause()
    sequencePlaybackController?.pause()
    stopAudioPlayback()
}

function handlePlay() {
    sequencePlaybackController?.pause()
    playbackController?.updateSettings(settings.value)
    playbackController?.seek(currentFrame.value)
    playbackController?.play()
}

function handlePause() {
    stopAnyPlayback()
}

function handleStop() {
    sequencePlaybackController?.pause()
    playbackController?.stop()
    stopAudioPlayback()
}

function handleToggleSequencePlay() {
    if (isSequencePlaying.value) {
        sequencePlaybackController?.pause()
        stopAudioPlayback()
        return
    }
    playbackController?.pause()
    sequencePlaybackController?.updateClips(sequence.value.clips)
    sequencePlaybackController?.playFromClip(activeClip.value.id, currentFrame.value)
}

function handleFirstFrame() {
    stopAnyPlayback()
    handleSetCurrentFrame(settings.value.startFrame)
}

function handleLastFrame() {
    stopAnyPlayback()
    handleSetCurrentFrame(settings.value.endFrame)
}

function handlePrevFrame() {
    sequencePlaybackController?.pause()
    playbackController?.step(-1)
}

function handleNextFrame() {
    sequencePlaybackController?.pause()
    playbackController?.step(1)
}

function handlePrevKeyframe() {
    const kf = findNearestKeyframe(animations.value, selectedIds.value, currentFrame.value, 'prev')
    if (kf !== null) {
        handleSetCurrentFrame(kf)
        showNotice(`Jumped to Keyframe ${kf}`)
    } else {
        showNotice('No earlier keyframe found')
    }
}

function handleNextKeyframe() {
    const kf = findNearestKeyframe(animations.value, selectedIds.value, currentFrame.value, 'next')
    if (kf !== null) {
        handleSetCurrentFrame(kf)
        showNotice(`Jumped to Keyframe ${kf}`)
    } else {
        showNotice('No later keyframe found')
    }
}

function handleSetCurrentFrame(frame: number) {
    const clamped = Math.max(
        settings.value.startFrame,
        Math.min(Math.max(settings.value.endFrame, settings.value.totalFrames), Math.round(frame))
    )
    if (playbackController) {
        playbackController.updateSettings({
            ...settings.value,
            endFrame: Math.max(settings.value.endFrame, clamped)
        })
        playbackController.seek(clamped)
    } else {
        currentFrame.value = clamped
    }
}

function handleToggleLoop() {
    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            loop: !scene.animation.loop
        }
    }))
    showNotice(settings.value.loop ? 'Looping enabled' : 'Looping disabled')
}

// --- Clip Sequence Operations ---
function switchClipInternal(clipId: string, targetFrame?: number) {
    const target = sequence.value.clips.find(c => c.id === clipId)
    if (!target) return

    unkeyedOverrides.value.clear()
    selectedIds.value = []
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    draft.value = null
    activeInteraction.value = null

    sequence.value = {
        ...sequence.value,
        activeClipId: target.id
    }

    const frame = targetFrame !== undefined ? targetFrame : target.scene.animation.startFrame
    currentFrame.value = frame
    playbackController?.updateSettings({
        fps: target.fps,
        startFrame: target.scene.animation.startFrame,
        endFrame: target.scene.animation.endFrame,
        totalFrames: target.scene.animation.totalFrames,
        loop: target.scene.animation.loop
    })
    playbackController?.seek(frame)
    loadedAudioAssetId = null
}

function handleSelectClip(clipId: string) {
    if (clipId === activeClip.value.id) return
    stopAnyPlayback()
    switchClipInternal(clipId)
    const selected = sequence.value.clips.find(c => c.id === clipId)
    if (selected) {
        showNotice(`Switched to "${selected.name}"`)
    }
}

function handleAddClip() {
    stopAnyPlayback()
    pushHistory('Add Clip')

    const existingCount = sequence.value.clips.length
    let candidateName = `Scene ${existingCount + 1}`
    const names = new Set(sequence.value.clips.map(c => c.name))
    let n = existingCount + 1
    while (names.has(candidateName)) {
        n += 1
        candidateName = `Scene ${n}`
    }

    const newScene = createEmptyScene({
        width: activeScene.value.width,
        height: activeScene.value.height,
        startFrame: 0,
        endFrame: 60,
        totalFrames: 60
    })
    const newClip = createClip(candidateName, newScene, activeClip.value.fps)

    const activeIdx = sequence.value.clips.findIndex(c => c.id === activeClip.value.id)
    const insertIdx = activeIdx === -1 ? sequence.value.clips.length : activeIdx + 1
    const nextClips = [...sequence.value.clips]
    nextClips.splice(insertIdx, 0, newClip)

    sequence.value = {
        ...sequence.value,
        clips: nextClips
    }
    switchClipInternal(newClip.id)
    showNotice(`Added "${newClip.name}"`)
}

function handleDuplicateClip(clipId: string) {
    const sourceIdx = sequence.value.clips.findIndex(c => c.id === clipId)
    if (sourceIdx === -1) return

    stopAnyPlayback()
    pushHistory('Duplicate Clip')

    const source = sequence.value.clips[sourceIdx]
    const existingNames = sequence.value.clips.map(c => c.name)
    const copy = duplicateClipIndependent(source, existingNames)

    const nextClips = [...sequence.value.clips]
    nextClips.splice(sourceIdx + 1, 0, copy)

    sequence.value = {
        ...sequence.value,
        clips: nextClips
    }
    switchClipInternal(copy.id)
    showNotice(`Duplicated "${source.name}"`)
}

function handleRenameClip(clipId: string, name: string) {
    const cleaned = name.trim()
    const target = sequence.value.clips.find(c => c.id === clipId)
    if (!target || !cleaned || cleaned === target.name) return

    pushHistory('Rename Clip')
    updateClipById(clipId, clip => ({ ...clip, name: cleaned }))
    showNotice(`Renamed scene to "${cleaned}"`)
}

function handleDeleteClip(clipId: string) {
    const idx = sequence.value.clips.findIndex(c => c.id === clipId)
    if (idx === -1) return

    stopAnyPlayback()
    pushHistory('Delete Clip')

    if (sequence.value.clips.length <= 1) {
        const freshScene = createEmptyScene({
            width: activeScene.value.width,
            height: activeScene.value.height
        })
        const freshClip = createClip('Scene 1', freshScene, activeClip.value.fps)
        sequence.value = {
            ...sequence.value,
            clips: [freshClip]
        }
        switchClipInternal(freshClip.id)
        showNotice('Reset final clip to blank scene')
        return
    }

    const removedName = sequence.value.clips[idx].name
    const nextClips = sequence.value.clips.filter(c => c.id !== clipId)
    const wasActive = clipId === activeClip.value.id

    sequence.value = {
        ...sequence.value,
        clips: nextClips
    }

    if (wasActive) {
        const fallback = nextClips[Math.min(idx, nextClips.length - 1)]
        switchClipInternal(fallback.id)
    }
    showNotice(`Deleted "${removedName}"`)
}

function handleReorderClip(sourceId: string, targetId: string, position: 'before' | 'after') {
    if (sourceId === targetId) return
    const sourceIdx = sequence.value.clips.findIndex(c => c.id === sourceId)
    const targetIdx = sequence.value.clips.findIndex(c => c.id === targetId)
    if (sourceIdx === -1 || targetIdx === -1) return

    pushHistory('Reorder Clips')
    const nextClips = [...sequence.value.clips]
    const [moved] = nextClips.splice(sourceIdx, 1)

    const updatedTargetIdx = nextClips.findIndex(c => c.id === targetId)
    const insertIdx = position === 'before' ? updatedTargetIdx : updatedTargetIdx + 1
    nextClips.splice(insertIdx, 0, moved)

    sequence.value = {
        ...sequence.value,
        clips: nextClips
    }
    showNotice('Clip order updated')
}

function handleReorderClipStep(clipId: string, delta: -1 | 1) {
    const idx = sequence.value.clips.findIndex(c => c.id === clipId)
    if (idx === -1) return
    const nextIdx = idx + delta
    if (nextIdx < 0 || nextIdx >= sequence.value.clips.length) return
    pushHistory('Reorder Clips')
    const nextClips = [...sequence.value.clips]
    const [moved] = nextClips.splice(idx, 1)
    nextClips.splice(nextIdx, 0, moved)
    sequence.value = { ...sequence.value, clips: nextClips }
    showNotice('Clip order updated')
}

function handleOpenClipProperties(clipId: string) {
    if (sequence.value.activeClipId !== clipId) {
        handleSelectClip(clipId)
    }
    uiPrefs.value.isFullCanvas = false
    uiPrefs.value.showRightPanel = true
    inspectorTab.value = 'scene'
}
function getSceneInsertCenter(): Point {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) {
        return cameraViewEnabled.value
            ? {
                x: activeScene.value.width / 2 + (evaluatedCamera.value.x || 0),
                y: activeScene.value.height / 2 + (evaluatedCamera.value.y || 0)
            }
            : { x: activeScene.value.width / 2, y: activeScene.value.height / 2 }
    }
    const rect = el.getBoundingClientRect()
    const worldCenter = screenToSceneWorld(
        { x: rect.width / 2, y: rect.height / 2 },
        offset.value,
        zoom.value,
        evaluatedCamera.value,
        activeScene.value.width,
        activeScene.value.height,
        cameraViewEnabled.value
    )
    if (cameraViewEnabled.value) {
        // In Camera View, insert directly at the visible camera viewport center if inside camera frame
        const stageCenter = screenToWorld(
            { x: rect.width / 2, y: rect.height / 2 },
            offset.value,
            zoom.value
        )
        const inCamStage =
            stageCenter.x >= 0 &&
            stageCenter.x <= activeScene.value.width &&
            stageCenter.y >= 0 &&
            stageCenter.y <= activeScene.value.height
        return inCamStage
            ? worldCenter
            : {
                x: activeScene.value.width / 2 + (evaluatedCamera.value.x || 0),
                y: activeScene.value.height / 2 + (evaluatedCamera.value.y || 0)
            }
    }
    const inStage =
        worldCenter.x >= 0 &&
        worldCenter.x <= activeScene.value.width &&
        worldCenter.y >= 0 &&
        worldCenter.y <= activeScene.value.height
    return inStage ? worldCenter : { x: activeScene.value.width / 2, y: activeScene.value.height / 2 }
}

function insertObjectsIntoActiveScene(newObjects: DesignerObject[], description: string) {
    if (newObjects.length === 0) return

    const normalizedObjects = newObjects.map(o =>
        o.parentId === undefined && !o.groupId ? { ...o, parentId: null } : o
    )

    pushHistory(description)

    let nextTracks = [...animations.value]
    if (autoKeyEnabled.value) {
        for (const obj of normalizedObjects) {
            const kf: Keyframe = {
                id: generateUniqueId('kf'),
                frame: currentFrame.value,
                state: captureObjectState(obj),
                interpolation: 'linear'
            }
            nextTracks.push({
                id: generateUniqueId('anim'),
                objectId: obj.id,
                keyframes: [kf]
            })
        }
    }

    updateActiveScene(scene => ({
        ...scene,
        objects: [...scene.objects, ...normalizedObjects],
        animation: {
            ...scene.animation,
            tracks: nextTracks
        }
    }))

    const rootIds = normalizedObjects.filter(o => !getObjectParentId(o)).map(o => o.id)
    selectedIds.value = rootIds.length > 0 ? rootIds : [normalizedObjects[0].id]
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    activeTool.value = 'select'
    showNotice(description)
}

function handleAddObject(kind: AddObjectKind, sides = 5) {
    if (kind === 'custom-polygon') {
        draft.value = { kind: 'polygon', points: [], anchors: [], closed: true }
        selectedIds.value = []
        activeTool.value = 'pointer'
        showNotice('Click canvas to place vertices. Double-click or Enter to finish.')
        return
    }

    if (kind === 'custom-pen') {
        draft.value = { kind: 'pen', points: [], anchors: [], closed: false }
        selectedIds.value = []
        activeTool.value = 'pen'
        showNotice('Click canvas for anchors, drag for smooth Bézier handles.')
        return
    }

    const center = getSceneInsertCenter()
    const newObj = createObjectFromAddKind(kind, center, sides)
    insertObjectsIntoActiveScene([newObj], `Add ${newObj.name}`)
}

function finishDraft() {
    if (!draft.value) return

    if (draft.value.kind === 'freeform') {
        if (draft.value.points.length < 2) {
            cancelDraft()
            return
        }
        const { anchors } = optimizeFreeformPath(draft.value.points, freeformQuality.value, false)
        const normalized = normalizePathAnchors(anchors)
        const newObj = makeDesignerObject(
            generateUniqueId('pen'),
            'Freeform Stroke',
            'pen',
            normalized.offsetX,
            normalized.offsetY,
            normalized.width,
            normalized.height,
            {
                anchors: normalized.anchors,
                points: normalized.anchors.map(a => ({ x: a.x, y: a.y })),
                fillMode: 'none',
                strokeMode: 'solid',
                strokeWidth: 2,
                closed: false
            }
        )
        draft.value = null
        activeInteraction.value = null
        insertObjectsIntoActiveScene([newObj], 'Draw Freeform Path')
        return
    }

    const draftAnchors: PathAnchor[] = draft.value.anchors && draft.value.anchors.length > 0
        ? draft.value.anchors
        : draft.value.points.map((p, idx) => ({
            id: `draft_${idx}`,
            x: p.x,
            y: p.y,
            type: 'corner' as AnchorType,
            handleIn: null,
            handleOut: null
        }))

    if (draftAnchors.length < 2) {
        cancelDraft()
        return
    }

    const isClosed = Boolean(draft.value.closed)
    const normalized = normalizePathAnchors(draftAnchors)
    const newObj = makeDesignerObject(
        generateUniqueId(isClosed ? 'polygon' : 'curve'),
        isClosed ? 'Vector Polygon' : 'Bézier Path',
        isClosed ? 'polygon' : 'curve',
        normalized.offsetX,
        normalized.offsetY,
        normalized.width,
        normalized.height,
        {
            anchors: normalized.anchors,
            points: normalized.anchors.map(a => ({ x: a.x, y: a.y })),
            fillMode: isClosed ? 'solid' : 'none',
            strokeMode: 'solid',
            strokeWidth: 2,
            closed: isClosed
        }
    )

    draft.value = null
    activeInteraction.value = null
    insertObjectsIntoActiveScene([newObj], `Create ${newObj.name}`)
}

function cancelDraft() {
    draft.value = null
    activeInteraction.value = null
    activeTool.value = 'select'
    showNotice('Drawing cancelled')
}

async function handleSvgFileSelect(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const parsed = await parseSvgFile(file)
        const center = getSceneInsertCenter()
        const svgObj = makeDesignerObject(
            generateUniqueId('svg'),
            parsed.name,
            'svg',
            Math.round(center.x - parsed.width / 2),
            Math.round(center.y - parsed.height / 2),
            parsed.width,
            parsed.height,
            {
                svgData: parsed.markup,
                fillMode: 'none',
                strokeMode: 'none'
            }
        )
        insertObjectsIntoActiveScene([svgObj], `Import SVG "${parsed.name}"`)
    } catch (err) {
        alert('Failed to import SVG: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
        input.value = ''
    }
}

async function handleImageObjectFileSelect(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const asset = await readImageFileAsAsset(file)
        registerAsset(asset)

        const rawW = asset.width || 320
        const rawH = asset.height || 240
        const maxDim = Math.min(420, Math.min(activeScene.value.width, activeScene.value.height) * 0.7)
        const scale = Math.max(rawW, rawH) > maxDim ? maxDim / Math.max(rawW, rawH) : 1
        const w = Math.max(24, Math.round(rawW * scale))
        const h = Math.max(24, Math.round(rawH * scale))
        const center = getSceneInsertCenter()

        const imgObj = makeDesignerObject(
            generateUniqueId('image'),
            file.name.replace(/\.[^.]+$/, '') || 'Image',
            'image',
            Math.round(center.x - w / 2),
            Math.round(center.y - h / 2),
            w,
            h,
            {
                imageAssetId: asset.id,
                imageData: asset.dataUrl,
                fillMode: 'none',
                strokeMode: 'none',
                strokeWidth: 0
            }
        )
        insertObjectsIntoActiveScene([imgObj], `Import Image "${imgObj.name}"`)
    } catch (err) {
        alert('Failed to import image: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
        input.value = ''
    }
}

async function handleFfobjFileSelect(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const parsed = await parseObjectImportFile(file)
        const normalizedObjs = parsed.objects.some(o => o.parentId === undefined)
            ? migrateLegacyGroupsToHierarchy(parsed.objects)
            : parsed.objects
        insertObjectsIntoActiveScene(normalizedObjs, `Import "${parsed.name}"`)
    } catch (err) {
        alert('Failed to import .ffobj: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
        input.value = ''
    }
}

// --- Object Tree, Hierarchy & Layer Operations ---
function handleSelectObject(id: string, additive: boolean) {
    if (additive) {
        selectedIds.value = selectedIds.value.includes(id)
            ? selectedIds.value.filter(item => item !== id)
            : [...selectedIds.value, id]
    } else {
        selectedIds.value = [id]
    }
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    if (selectedIds.value.length > 0 && inspectorTab.value === 'scene') {
        inspectorTab.value = 'object'
    }
}

function handleToggleHidden(id: string) {
    pushHistory('Toggle Visibility')
    updateActiveScene(scene => ({
        ...scene,
        objects: scene.objects.map(obj =>
            obj.id === id ? { ...obj, hidden: !obj.hidden } : obj
        )
    }))
}

function handleToggleLocked(id: string) {
    pushHistory('Toggle Lock')
    updateActiveScene(scene => ({
        ...scene,
        objects: scene.objects.map(obj =>
            obj.id === id ? { ...obj, locked: !obj.locked } : obj
        )
    }))
}

function handleRename(id: string, name: string) {
    pushHistory('Rename Object')
    updateActiveScene(scene => ({
        ...scene,
        objects: scene.objects.map(obj =>
            obj.id === id ? { ...obj, name } : obj
        )
    }))
}

function handleDeleteObject(id: string) {
    pushHistory('Delete Object')
    const toRemove = new Set<string>([id])
    for (const descId of getDescendantIds(id, objects.value)) {
        toRemove.add(descId)
    }

    updateActiveScene(scene => ({
        ...scene,
        objects: scene.objects.filter(obj => !toRemove.has(obj.id)),
        animation: {
            ...scene.animation,
            tracks: scene.animation.tracks.filter(a => !toRemove.has(a.objectId))
        }
    }))
    selectedIds.value = selectedIds.value.filter(item => !toRemove.has(item))
    selectedKeyframeId.value = null
}

function handleDuplicateObject(id: string) {
    const target = objects.value.find(o => o.id === id)
    if (!target) return

    const sourceIds = new Set<string>([id])
    for (const d of getDescendantIds(id, objects.value)) {
        sourceIds.add(d)
    }
    const sourceObjs = objects.value.filter(o => sourceIds.has(o.id))
    const { objects: clonedObjs } = remapObjectsWithNewIds(sourceObjs, 20, 20, ' Copy')
    insertObjectsIntoActiveScene(clonedObjs, `Duplicate ${target.name}`)
}

function remapLocalStateForReparent(
    baseTarget: DesignerObject,
    oldParentId: string | null,
    newParentId: string | null,
    sceneAtPose: DesignerObject[],
    state: ObjectAnimatableState
): ObjectAnimatableState {
    const oldParentWorld = oldParentId ? getWorldMatrix(oldParentId, sceneAtPose) : IDENTITY_MATRIX
    const newParentWorld = newParentId ? getWorldMatrix(newParentId, sceneAtPose) : IDENTITY_MATRIX
    if (!isMatrixInvertible(newParentWorld)) return state

    const oldLocalMat = getLocalMatrix(applyStateToObject(baseTarget, state))
    const worldMat = multiplyMatrices(oldParentWorld, oldLocalMat)
    const nextLocalMat = multiplyMatrices(invertMatrix(newParentWorld), worldMat)
    const px = baseTarget.pivotX !== undefined ? baseTarget.pivotX : 0.5
    const py = baseTarget.pivotY !== undefined ? baseTarget.pivotY : 0.5
    const decomposed = decomposeMatrixToTransform(
        nextLocalMat,
        state.width,
        state.height,
        px,
        py,
        state.scaleX
    )
    return {
        ...state,
        x: decomposed.x,
        y: decomposed.y,
        rotation: decomposed.rotation,
        scaleX: decomposed.scaleX,
        scaleY: decomposed.scaleY
    }
}

function applyReparentTransitions(pairs: Array<{ objectId: string; newParentId: string | null }>): boolean {
    let nextObjects = [...objects.value]
    let nextTracks = [...animations.value]

    for (const { objectId, newParentId } of pairs) {
        const target = nextObjects.find(o => o.id === objectId)
        if (!target) continue
        const oldParentId = getObjectParentId(target)
        const res = reparentObjectPreserveWorld(nextObjects, objectId, newParentId)
        if (!res.ok) {
            if (res.reason) showNotice(res.reason)
            return false
        }

        const trackIdx = nextTracks.findIndex(t => t.objectId === objectId)
        if (trackIdx !== -1 && nextTracks[trackIdx].keyframes.length > 0) {
            const track = nextTracks[trackIdx]
            const remappedKfs = track.keyframes.map(kf => {
                const frameScene = evaluateSceneAtFrame(nextObjects, nextTracks, kf.frame)
                return {
                    ...kf,
                    state: remapLocalStateForReparent(target, oldParentId, newParentId, frameScene, kf.state)
                }
            })
            nextTracks[trackIdx] = { ...track, keyframes: remappedKfs }
        }

        const override = unkeyedOverrides.value.get(objectId)
        if (override) {
            const remappedOverride = remapLocalStateForReparent(
                target,
                oldParentId,
                newParentId,
                evaluatedObjects.value,
                override
            )
            unkeyedOverrides.value.set(objectId, remappedOverride)
        }

        nextObjects = res.objects
    }

    updateActiveScene(scene => ({
        ...scene,
        objects: nextObjects,
        animation: {
            ...scene.animation,
            tracks: nextTracks
        }
    }))
    return true
}

function handleReparentObject(objectId: string, newParentId: string | null) {
    if (wouldCreateCycle(objectId, newParentId, objects.value)) {
        showNotice('Cannot create cyclic parent-child relationship')
        return
    }
    pushHistory(newParentId ? 'Reparent Object' : 'Move Object to Root')
    if (applyReparentTransitions([{ objectId, newParentId }])) {
        showNotice(newParentId ? 'Object reparented' : 'Moved to root level')
    }
}

function handleParentSelectionToLast() {
    if (selectedIds.value.length < 2) {
        showNotice('Select child object(s) then the target parent last')
        return
    }
    const targetParentId = selectedIds.value[selectedIds.value.length - 1]
    const childIds = selectedIds.value.slice(0, -1)
    for (const cid of childIds) {
        if (wouldCreateCycle(cid, targetParentId, objects.value)) {
            showNotice('Cannot create cycle while parenting selection')
            return
        }
    }
    pushHistory('Parent Selection')
    if (applyReparentTransitions(childIds.map(id => ({ objectId: id, newParentId: targetParentId })))) {
        showNotice('Parented selection')
    }
}

function handleUnparentSelection() {
    const parented = selectedObjects.value.filter(o => getObjectParentId(o) !== null)
    if (parented.length === 0) {
        showNotice('Selected object(s) already at root level')
        return
    }
    pushHistory('Move to Root')
    if (applyReparentTransitions(parented.map(o => ({ objectId: o.id, newParentId: null })))) {
        showNotice('Moved selection to root level')
    }
}

function handleReorderObjectRelative(sourceId: string, targetId: string, position: 'before' | 'after') {
    if (sourceId === targetId) return
    const targetObj = objects.value.find(o => o.id === targetId)
    if (!targetObj) return
    const nextParentId = getObjectParentId(targetObj)
    if (wouldCreateCycle(sourceId, nextParentId, objects.value)) return

    pushHistory('Reorder Layer')
    updateActiveScene(scene => {
        const source = scene.objects.find(o => o.id === sourceId)
        if (!source) return scene
        const updatedSource = { ...source, parentId: nextParentId }
        const without = scene.objects.filter(o => o.id !== sourceId)
        const targetIdx = without.findIndex(o => o.id === targetId)
        if (targetIdx === -1) return scene
        const insertIdx = position === 'before' ? targetIdx + 1 : targetIdx
        without.splice(insertIdx, 0, updatedSource)
        return { ...scene, objects: without }
    })
}

function handleReorderObject(id: string, direction: -1 | 1) {
    const idx = objects.value.findIndex(o => o.id === id)
    if (idx === -1) return
    const nextIdx = idx + direction
    if (nextIdx < 0 || nextIdx >= objects.value.length) return

    pushHistory('Reorder Layer')
    updateActiveScene(scene => {
        const nextObjs = [...scene.objects]
        const [item] = nextObjs.splice(idx, 1)
        nextObjs.splice(nextIdx, 0, item)
        return { ...scene, objects: nextObjs }
    })
}

function handleBringToFront(id: string) {
    const idx = objects.value.findIndex(o => o.id === id)
    if (idx === -1 || idx === objects.value.length - 1) return
    pushHistory('Bring to Front')
    updateActiveScene(scene => {
        const nextObjs = [...scene.objects]
        const [item] = nextObjs.splice(idx, 1)
        nextObjs.push(item)
        return { ...scene, objects: nextObjs }
    })
}

function handleSendToBack(id: string) {
    const idx = objects.value.findIndex(o => o.id === id)
    if (idx <= 0) return
    pushHistory('Send to Back')
    updateActiveScene(scene => {
        const nextObjs = [...scene.objects]
        const [item] = nextObjs.splice(idx, 1)
        nextObjs.unshift(item)
        return { ...scene, objects: nextObjs }
    })
}

// --- Scene Properties Handlers ---
function handleUpdateDimensions(width: number, height: number) {
    const w = Math.max(100, Math.min(4096, Math.round(width)))
    const h = Math.max(100, Math.min(4096, Math.round(height)))
    if (w === activeScene.value.width && h === activeScene.value.height) return

    pushHistory('Update Canvas Dimensions')
    updateActiveScene(scene => ({ ...scene, width: w, height: h }))
    showNotice(`Canvas set to ${w}×${h}`)
}

function handleUpdateBackground(patch: Partial<AnimationScene['background']>) {
    pushHistory('Update Scene Background')
    updateActiveScene(scene => ({
        ...scene,
        background: {
            ...scene.background,
            ...patch
        }
    }))
}

async function handleBgImageFileSelect(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const asset = await readImageFileAsAsset(file)
        pushHistory('Set Background Image')
        registerAsset(asset)
        updateActiveScene(scene => ({
            ...scene,
            background: {
                ...scene.background,
                type: 'image',
                imageAssetId: asset.id,
                imageDataUrl: asset.dataUrl
            }
        }))
        showNotice(`Background image "${asset.name}" applied`)
    } catch (err) {
        alert('Failed to load background image: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
        input.value = ''
    }
}

function handleClearBackgroundImage() {
    pushHistory('Clear Background Image')
    updateActiveScene(scene => ({
        ...scene,
        background: {
            ...scene.background,
            type: 'color',
            imageAssetId: undefined,
            imageDataUrl: undefined
        }
    }))
}

function handleUpdateSceneTiming(patch: {
    fps?: number
    startFrame?: number
    endFrame?: number
    loop?: boolean
}) {
    pushHistory('Update Scene Timing')
    updateActiveClip(clip => {
        const nextFps = patch.fps !== undefined ? Math.max(1, Math.min(120, Math.round(patch.fps))) : clip.fps
        const nextStart = patch.startFrame !== undefined ? Math.max(0, Math.round(patch.startFrame)) : clip.scene.animation.startFrame
        const nextEnd = patch.endFrame !== undefined ? Math.max(nextStart, Math.round(patch.endFrame)) : Math.max(nextStart, clip.scene.animation.endFrame)
        const maxKf = getMaxKeyframeFrame(clip.scene)
        const nextTotal = Math.max(nextEnd, maxKf, clip.scene.animation.totalFrames)
        const nextLoop = patch.loop !== undefined ? patch.loop : clip.scene.animation.loop

        return {
            ...clip,
            fps: nextFps,
            scene: {
                ...clip.scene,
                animation: {
                    ...clip.scene.animation,
                    startFrame: nextStart,
                    endFrame: nextEnd,
                    totalFrames: nextTotal,
                    loop: nextLoop
                }
            }
        }
    })
    if (currentFrame.value < settings.value.startFrame) {
        currentFrame.value = settings.value.startFrame
    } else if (currentFrame.value > settings.value.endFrame) {
        currentFrame.value = settings.value.endFrame
    }
    showNotice('Scene timing updated')
}

function handleExtendRangeToKeyframes() {
    const maxKf = getMaxKeyframeFrame(activeScene.value)
    if (maxKf > activeScene.value.animation.endFrame) {
        handleUpdateSceneTiming({ endFrame: maxKf })
    }
}

function handleApplySettingsModal(updated: AnimationSettings) {
    handleUpdateSceneTiming({
        fps: updated.fps,
        startFrame: updated.startFrame,
        endFrame: updated.endFrame,
        loop: updated.loop
    })
}

// --- Camera Handlers ---
function handleUpdateCamera(patch: Partial<SceneCameraState>) {
    pushHistory('Update Camera')
    const nextState: SceneCameraState = {
        ...evaluatedCamera.value,
        ...patch
    }
    const existingIdx = cameraKeyframes.value.findIndex(k => k.frame === currentFrame.value)

    if (existingIdx !== -1 || cameraKeyframes.value.length > 0 || autoKeyEnabled.value) {
        const existing = cameraKeyframes.value[existingIdx]
        const newKf: CameraKeyframe = {
            id: existing?.id ?? generateUniqueId('camkf'),
            frame: currentFrame.value,
            state: nextState,
            interpolation: existing?.interpolation ?? 'linear'
        }
        updateActiveScene(scene => ({
            ...scene,
            camera: cameraKeyframes.value.length === 0 ? nextState : scene.camera,
            animation: {
                ...scene.animation,
                cameraKeyframes: upsertCameraKeyframe(scene.animation.cameraKeyframes, newKf)
            }
        }))
    } else {
        updateActiveScene(scene => ({
            ...scene,
            camera: nextState
        }))
    }
}

function handleResetCamera() {
    pushHistory('Reset Camera')
    const defaults = createDefaultCamera()
    if (hasCameraKeyframeAtCurrentFrame.value) {
        const existing = cameraKeyframes.value.find(k => k.frame === currentFrame.value)!
        updateActiveScene(scene => ({
            ...scene,
            animation: {
                ...scene.animation,
                cameraKeyframes: upsertCameraKeyframe(scene.animation.cameraKeyframes, {
                    ...existing,
                    state: defaults
                })
            }
        }))
    } else {
        updateActiveScene(scene => ({
            ...scene,
            camera: defaults
        }))
    }
    showNotice('Camera reset')
}

function addOrUpdateCameraKeyframe() {
    pushHistory(`Keyframe Camera @ ${currentFrame.value}`)
    const existing = cameraKeyframes.value.find(k => k.frame === currentFrame.value)
    const kf: CameraKeyframe = {
        id: existing?.id ?? generateUniqueId('camkf'),
        frame: currentFrame.value,
        state: { ...evaluatedCamera.value },
        interpolation: existing?.interpolation ?? 'linear'
    }
    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            cameraKeyframes: upsertCameraKeyframe(scene.animation.cameraKeyframes, kf)
        }
    }))
    selectedCameraKeyframeId.value = kf.id
    showNotice(`Camera keyframe saved at frame ${currentFrame.value}`)
}

function deleteCameraKeyframe(keyframeId?: string) {
    const targetId = keyframeId ?? selectedCameraKeyframeId.value
    pushHistory('Delete Camera Keyframe')
    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            cameraKeyframes: targetId
                ? removeCameraKeyframe(scene.animation.cameraKeyframes, targetId)
                : scene.animation.cameraKeyframes.filter(k => k.frame !== currentFrame.value)
        }
    }))
    selectedCameraKeyframeId.value = null
    showNotice('Camera keyframe deleted')
}

let isMovingCameraKeyframe = false
function moveCameraKeyframe(keyframeId: string, newFrame: number) {
    const kf = cameraKeyframes.value.find(k => k.id === keyframeId)
    if (!kf) return
    const clampedFrame = Math.max(0, Math.min(settings.value.totalFrames, newFrame))
    if (kf.frame === clampedFrame) return

    if (!isMovingCameraKeyframe) {
        pushHistory('Move Camera Keyframe')
        isMovingCameraKeyframe = true
    }

    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            cameraKeyframes: upsertCameraKeyframe(
                scene.animation.cameraKeyframes.filter(k => k.id !== keyframeId),
                { ...kf, frame: clampedFrame }
            )
        }
    }))
}

function updateCameraKeyframeInterpolation(mode: Interpolation) {
    pushHistory(`Set Camera Interpolation (${mode})`)
    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            cameraKeyframes: scene.animation.cameraKeyframes.map(k => {
                if (selectedCameraKeyframeId.value && k.id === selectedCameraKeyframeId.value) {
                    return { ...k, interpolation: mode }
                }
                if (!selectedCameraKeyframeId.value && k.frame === currentFrame.value) {
                    return { ...k, interpolation: mode }
                }
                return k
            })
        }
    }))
}

// --- Scene Audio Handlers ---
async function handleAudioFileSelect(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        const asset = await readAudioFileAsAsset(file)
        pushHistory('Attach Scene Audio')
        registerAsset(asset)
        updateActiveScene(scene => ({
            ...scene,
            audio: {
                id: generateUniqueId('audio_track'),
                assetId: asset.id,
                name: asset.name,
                volume: 1,
                muted: false,
                startOffsetSec: 0,
                durationSec: asset.durationSec
            }
        }))
        loadedAudioAssetId = null
        showNotice(`Audio "${asset.name}" attached`)
    } catch (err) {
        alert('Failed to load audio file: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
        input.value = ''
    }
}

function handleUpdateAudio(patch: { volume?: number; muted?: boolean; startOffsetSec?: number }) {
    if (!activeScene.value.audio) return
    pushHistory('Update Audio Settings')
    updateActiveScene(scene => ({
        ...scene,
        audio: scene.audio ? { ...scene.audio, ...patch } : null
    }))
    syncAudioSourceAndPosition(isPlaying.value || isSequencePlaying.value)
}

function handleRemoveAudio() {
    if (!activeScene.value.audio) return
    pushHistory('Remove Scene Audio')
    stopAudioPlayback()
    loadedAudioAssetId = null
    updateActiveScene(scene => ({ ...scene, audio: null }))
    showNotice('Audio track removed')
}

// --- Object Keyframe Management (Active Scene Only) ---
function addOrUpdateKeyframe(targetObjectId?: string) {
    const objectIdsToKeyframe = targetObjectId
        ? [targetObjectId]
        : (selectedIds.value.length > 0 ? selectedIds.value : objects.value.map(o => o.id))

    if (objectIdsToKeyframe.length === 0) return

    pushHistory(`Add Keyframe at frame ${currentFrame.value}`)
    const updatedAnimations = [...animations.value]

    for (const id of objectIdsToKeyframe) {
        const evaluated = evaluatedObjects.value.find(o => o.id === id)
        if (!evaluated) continue

        const stateSnapshot = captureObjectState(evaluated)
        let trackIndex = updatedAnimations.findIndex(a => a.objectId === id)

        if (trackIndex === -1) {
            const newTrack: ObjectAnimation = {
                id: generateUniqueId('anim'),
                objectId: id,
                keyframes: []
            }
            updatedAnimations.push(newTrack)
            trackIndex = updatedAnimations.length - 1
        }

        const existingKeyframe = updatedAnimations[trackIndex].keyframes.find(
            k => k.frame === currentFrame.value
        )

        const newKeyframe: Keyframe = {
            id: existingKeyframe?.id ?? generateUniqueId('kf'),
            frame: currentFrame.value,
            state: stateSnapshot,
            interpolation: existingKeyframe?.interpolation ?? 'linear'
        }

        updatedAnimations[trackIndex] = {
            ...updatedAnimations[trackIndex],
            keyframes: upsertKeyframe(updatedAnimations[trackIndex].keyframes, newKeyframe)
        }

        selectedKeyframeId.value = newKeyframe.id
        unkeyedOverrides.value.delete(id)
    }

    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            tracks: updatedAnimations
        }
    }))
    showNotice(`Keyframe saved at frame ${currentFrame.value}`)
}

function deleteKeyframe(keyframeId?: string, objectId?: string) {
    pushHistory('Delete Keyframe')
    const targetKfId = keyframeId ?? selectedKeyframeId.value

    let updated = [...animations.value]
    if (targetKfId) {
        updated = updated.map(track => ({
            ...track,
            keyframes: removeKeyframe(track.keyframes, targetKfId)
        }))
    } else {
        const targetIds = objectId ? [objectId] : selectedIds.value
        updated = updated.map(track => {
            if (targetIds.includes(track.objectId)) {
                return {
                    ...track,
                    keyframes: track.keyframes.filter(k => k.frame !== currentFrame.value)
                }
            }
            return track
        })
    }

    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            tracks: updated
        }
    }))
    selectedKeyframeId.value = null
    showNotice('Keyframe deleted')
}

let isMovingKeyframe = false
function moveKeyframe(keyframeId: string, objectId: string, newFrame: number) {
    const trackIndex = animations.value.findIndex(a => a.objectId === objectId)
    if (trackIndex === -1) return

    const track = animations.value[trackIndex]
    const keyframe = track.keyframes.find(k => k.id === keyframeId)
    const clampedFrame = Math.max(0, Math.min(settings.value.totalFrames, newFrame))
    if (!keyframe || keyframe.frame === clampedFrame) return

    if (!isMovingKeyframe) {
        pushHistory('Move Keyframe')
        isMovingKeyframe = true
    }

    const filtered = track.keyframes.filter(k => k.id !== keyframeId && k.frame !== clampedFrame)
    filtered.push({ ...keyframe, frame: clampedFrame })

    const updated = [...animations.value]
    updated[trackIndex] = {
        ...track,
        keyframes: sortKeyframes(filtered)
    }

    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            tracks: updated
        }
    }))
}

function setKeyframeInterpolationById(keyframeId: string, objectId: string, mode: Interpolation) {
    pushHistory(`Set Interpolation to ${mode}`)
    const updated = animations.value.map(track => {
        if (track.objectId !== objectId) return track
        return {
            ...track,
            keyframes: track.keyframes.map(k => (k.id === keyframeId ? { ...k, interpolation: mode } : k))
        }
    })
    updateActiveScene(scene => ({
        ...scene,
        animation: { ...scene.animation, tracks: updated }
    }))
    showNotice(`Interpolation set to ${mode.toUpperCase()}`)
}

function setCameraKeyframeInterpolationById(keyframeId: string, mode: Interpolation) {
    pushHistory(`Set Camera Interpolation to ${mode}`)
    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            cameraKeyframes: scene.animation.cameraKeyframes.map(k =>
                k.id === keyframeId ? { ...k, interpolation: mode } : k
            )
        }
    }))
    showNotice(`Camera interpolation set to ${mode.toUpperCase()}`)
}

function updateKeyframeInterpolation(mode: Interpolation) {
    if (selectedIds.value.length === 0 && !selectedKeyframeId.value) return
    pushHistory(`Set Interpolation to ${mode}`)

    const updated = animations.value.map(track => {
        if (selectedKeyframeId.value) {
            return {
                ...track,
                keyframes: track.keyframes.map(k =>
                    k.id === selectedKeyframeId.value ? { ...k, interpolation: mode } : k
                )
            }
        }
        if (selectedIds.value.includes(track.objectId)) {
            return {
                ...track,
                keyframes: track.keyframes.map(k =>
                    k.frame === currentFrame.value ? { ...k, interpolation: mode } : k
                )
            }
        }
        return track
    })

    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            tracks: updated
        }
    }))
    showNotice(`Transition set to ${mode.toUpperCase()}`)
}

function handleCopyPose() {
    if (selectedIds.value.length === 0) return
    const items: Array<{ objectId: string; state: ObjectAnimatableState }> = []
    for (const id of selectedIds.value) {
        const evalObj = evaluatedObjects.value.find(o => o.id === id)
        if (evalObj) {
            items.push({ objectId: id, state: captureObjectState(evalObj) })
        }
    }
    if (items.length > 0) {
        poseClipboard.value = items
        showNotice(`Copied pose for ${items.length} object(s)`)
    }
}

function handlePastePose() {
    if (poseClipboard.value.length === 0) return
    const sceneObjIds = new Set(objects.value.map(o => o.id))
    const valid = poseClipboard.value.filter(item => sceneObjIds.has(item.objectId))
    if (valid.length === 0) {
        showNotice('Copied pose objects do not exist in this scene')
        return
    }

    pushHistory(`Paste Pose at frame ${currentFrame.value}`)
    const nextTracks = [...animations.value]
    for (const item of valid) {
        let trackIdx = nextTracks.findIndex(t => t.objectId === item.objectId)
        if (trackIdx === -1) {
            nextTracks.push({
                id: generateUniqueId('anim'),
                objectId: item.objectId,
                keyframes: []
            })
            trackIdx = nextTracks.length - 1
        }
        const existing = nextTracks[trackIdx].keyframes.find(k => k.frame === currentFrame.value)
        const newKf: Keyframe = {
            id: existing?.id ?? generateUniqueId('kf'),
            frame: currentFrame.value,
            state: {
                ...item.state,
                gradientStops: item.state.gradientStops ? item.state.gradientStops.map(s => ({ ...s })) : undefined
            },
            interpolation: existing?.interpolation ?? 'ease-in-out'
        }
        nextTracks[trackIdx] = {
            ...nextTracks[trackIdx],
            keyframes: upsertKeyframe(nextTracks[trackIdx].keyframes, newKf)
        }
        unkeyedOverrides.value.delete(item.objectId)
    }

    updateActiveScene(scene => ({
        ...scene,
        animation: {
            ...scene.animation,
            tracks: nextTracks
        }
    }))
    showNotice(`Pasted pose at frame ${currentFrame.value}`)
}

// --- Property & Canvas Edits ---
function updateSelectedObjectProperty(key: keyof DesignerObject, value: unknown) {
    if (selectedIds.value.length === 0) return
    pushHistory(`Update ${String(key)}`)
    applyObjectPropertyUpdates(selectedIds.value, { [key]: value } as Partial<DesignerObject>)
}

function applyBatchObjectPropertyUpdates(updatesById: Map<string, Partial<DesignerObject>>) {
    if (updatesById.size === 0) return
    let nextAnims = [...animations.value]
    let nextBaseObjs = [...objects.value]

    for (const [id, updates] of updatesById.entries()) {
        const evalObj = evaluatedObjects.value.find(o => o.id === id)
        if (!evalObj) continue
        const updatedEval = { ...evalObj, ...updates }

        let trackIndex = nextAnims.findIndex(a => a.objectId === id)
        const hasKf = trackIndex !== -1 && nextAnims[trackIndex].keyframes.some(k => k.frame === currentFrame.value)

        if (hasKf || autoKeyEnabled.value) {
            const stateSnapshot = captureObjectState(updatedEval)
            if (trackIndex === -1) {
                nextAnims.push({
                    id: generateUniqueId('anim'),
                    objectId: id,
                    keyframes: []
                })
                trackIndex = nextAnims.length - 1
            }
            const track = nextAnims[trackIndex]
            const existing = track.keyframes.find(k => k.frame === currentFrame.value)
            const newKf: Keyframe = {
                id: existing?.id ?? generateUniqueId('kf'),
                frame: currentFrame.value,
                state: stateSnapshot,
                interpolation: existing?.interpolation ?? 'linear'
            }
            nextAnims[trackIndex] = {
                ...track,
                keyframes: upsertKeyframe(track.keyframes, newKf)
            }
            unkeyedOverrides.value.delete(id)
        } else {
            const hasAnyKf = trackIndex !== -1 && nextAnims[trackIndex].keyframes.length > 0
            if (hasAnyKf) {
                unkeyedOverrides.value.set(id, captureObjectState(updatedEval))
            } else {
                nextBaseObjs = nextBaseObjs.map(o => (o.id === id ? { ...o, ...updates } : o))
                unkeyedOverrides.value.delete(id)
            }
        }
    }

    updateActiveScene(scene => ({
        ...scene,
        objects: nextBaseObjs,
        animation: {
            ...scene.animation,
            tracks: nextAnims
        }
    }))
}

function applyObjectPropertyUpdates(targetIds: string[], updates: Partial<DesignerObject>) {
    const batch = new Map<string, Partial<DesignerObject>>()
    for (const id of targetIds) {
        batch.set(id, updates)
    }
    applyBatchObjectPropertyUpdates(batch)
}

function updateObjectInScene(objectId: string, updates: Partial<DesignerObject>) {
    applyObjectPropertyUpdates([objectId], updates)
}

// --- Project Presets Workflow (Reuses DesignerPreset & preset.fun.ts) ---
function handleCreatePreset(name: string, category: string) {
    if (selectedObjects.value.length === 0) {
        showNotice('Select one or more objects first to create a preset')
        return
    }
    pushHistory(`Create Preset "${name}"`)
    const created = createPresetFromSelection(selectedObjects.value, name, category)
    presets.value = [...presets.value, created]
    showNotice(`Saved preset "${created.name}" (${created.elements.length} element${created.elements.length === 1 ? '' : 's'})`)
}

function handleOpenApplyPreset(presetId: string) {
    const preset = presets.value.find(p => p.id === presetId)
    if (!preset) return
    activePresetForApply.value = preset
    isApplyPresetModalOpen.value = true
}

function handleConfirmApplyPreset(
    presetId: string,
    mapping: Record<string, string>,
    options: { applyTransform: boolean; applyStyle: boolean }
) {
    const preset = presets.value.find(p => p.id === presetId) ?? activePresetForApply.value
    if (!preset) return

    const res = applyPresetWithMapping(evaluatedObjects.value, preset, mapping, options)
    if (res.appliedIds.length === 0) {
        showNotice(res.errors[0] || 'No matching targets selected')
        return
    }

    pushHistory(`Apply Preset "${preset.name}"`)

    const batch = new Map<string, Partial<DesignerObject>>()
    for (const targetId of res.appliedIds) {
        const updated = res.objects.find(o => o.id === targetId)
        if (!updated) continue
        const patch: Partial<DesignerObject> = {}
        if (options.applyTransform) {
            patch.x = updated.x
            patch.y = updated.y
            patch.width = updated.width
            patch.height = updated.height
            patch.rotation = updated.rotation
            patch.scaleX = updated.scaleX
            patch.scaleY = updated.scaleY
            patch.pivotX = updated.pivotX
            patch.pivotY = updated.pivotY
            patch.hidden = updated.hidden
        }
        if (options.applyStyle) {
            patch.opacity = updated.opacity
            patch.fillMode = updated.fillMode
            patch.fill = updated.fill
            patch.gradientAngle = updated.gradientAngle
            patch.gradientStops = updated.gradientStops
            patch.strokeMode = updated.strokeMode
            patch.stroke = updated.stroke
            patch.strokeWidth = updated.strokeWidth
            patch.strokeOpacity = updated.strokeOpacity
            patch.strokeDash = updated.strokeDash
            patch.strokeLinecap = updated.strokeLinecap
            patch.strokeLinejoin = updated.strokeLinejoin
            patch.radius = updated.radius
            if (updated.kind === 'text') {
                patch.text = updated.text
                patch.fontSize = updated.fontSize
                patch.fontFamily = updated.fontFamily
                patch.fontWeight = updated.fontWeight
                patch.textAlign = updated.textAlign
            }
        }
        batch.set(targetId, patch)
    }

    applyBatchObjectPropertyUpdates(batch)
    selectedIds.value = res.appliedIds
    isApplyPresetModalOpen.value = false
    activePresetForApply.value = null
    showNotice(`Applied preset "${preset.name}" to ${res.appliedIds.length} object(s)`)
}

function handleInsertPreset(presetId: string) {
    const preset = presets.value.find(p => p.id === presetId) ?? activePresetForApply.value
    if (!preset) return
    const inserted = instantiatePresetAsNewObjects(preset, getSceneInsertCenter())
    if (inserted.length === 0) return
    isApplyPresetModalOpen.value = false
    activePresetForApply.value = null
    insertObjectsIntoActiveScene(inserted, `Insert Preset "${preset.name}"`)
}

function handleDeletePreset(presetId: string) {
    const target = presets.value.find(p => p.id === presetId)
    if (!target) return
    pushHistory(`Remove Preset "${target.name}"`)
    presets.value = presets.value.filter(p => p.id !== presetId)
    if (activePresetForApply.value?.id === presetId) {
        isApplyPresetModalOpen.value = false
        activePresetForApply.value = null
    }
    showNotice(`Removed preset "${target.name}"`)
}

// --- Canvas Interactions ---
function handleCanvasPointerDown(event: PointerEvent) {
    const target = event.target as HTMLElement | SVGElement | null
    const canvasEl = canvasCompRef.value?.getCanvasElement()
    if (!canvasEl) return

    // Pan with middle button, Space+click, or Pan tool
    if (event.button === 1 || (event.button === 0 && (spacePressed.value || activeTool.value === 'pan'))) {
        activeInteraction.value = 'pan'
        dragStartPointer.value = { x: event.clientX, y: event.clientY }
        dragStartOffset.value = { ...offset.value }
        return
    }

    if (event.button !== 0) return

    const rect = canvasEl.getBoundingClientRect()
    const worldPoint = screenToSceneWorld(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        offset.value,
        zoom.value,
        evaluatedCamera.value,
        activeScene.value.width,
        activeScene.value.height,
        cameraViewEnabled.value
    )

    // Freeform Drawing Tool
    if (activeTool.value === 'freeform') {
        draft.value = { kind: 'freeform', points: [worldPoint], anchors: [] }
        activeInteraction.value = 'draw'
        return
    }

    // Bézier Pen Tool
    if (activeTool.value === 'pen') {
        if (!draft.value) {
            draft.value = {
                kind: 'pen',
                points: [worldPoint],
                anchors: [{
                    id: 'pen_a_0',
                    x: worldPoint.x,
                    y: worldPoint.y,
                    type: 'smooth',
                    handleIn: null,
                    handleOut: { x: 0, y: 0 }
                }],
                closed: false
            }
            activeInteraction.value = 'pen'
            dragStartPointer.value = worldPoint
            return
        }

        const first = draft.value.anchors?.[0]
        if (first && Math.hypot(worldPoint.x - first.x, worldPoint.y - first.y) < 12 / zoom.value && (draft.value.anchors?.length || 0) >= 3) {
            draft.value.closed = true
            finishDraft()
            return
        }

        const idx = draft.value.anchors?.length || 0
        draft.value.anchors?.push({
            id: `pen_a_${idx}`,
            x: worldPoint.x,
            y: worldPoint.y,
            type: 'smooth',
            handleIn: { x: 0, y: 0 },
            handleOut: { x: 0, y: 0 }
        })
        draft.value.points.push(worldPoint)
        activeInteraction.value = 'pen'
        dragStartPointer.value = worldPoint
        return
    }

    // Custom polygon vertex placement
    if (draft.value?.kind === 'polygon') {
        draft.value.points.push(worldPoint)
        return
    }

    // 1. Transform Handle clicked
    const handleAttr = target?.closest('[data-handle]')?.getAttribute('data-handle')
    const canDragSelection = selectionBounds.value && selectedObjects.value.some(o =>
        sceneHasHierarchy.value ? !isAncestorLocked(o, evaluatedObjects.value) : !o.locked
    )
    if (handleAttr && canDragSelection) {
        preDragHistoryClips.value = sequence.value.clips.map(cloneClip)
        dragDidMutate.value = false
        if (handleAttr === 'rotate') {
            activeInteraction.value = 'rotate'
            dragHandle.value = 'rotate'
            dragStartPointer.value = worldPoint
            captureObjectDragStarts()
            const singleOrig = sceneHasHierarchy.value && dragTopMostIds.value.length === 1
                ? dragStartSnapshot.value.find(o => o.id === dragTopMostIds.value[0])
                : null
            if (singleOrig) {
                dragRotateCenter.value = transformPoint(
                    getWorldMatrix(singleOrig, dragStartSnapshot.value),
                    {
                        x: singleOrig.width * (singleOrig.pivotX !== undefined ? singleOrig.pivotX : 0.5),
                        y: singleOrig.height * (singleOrig.pivotY !== undefined ? singleOrig.pivotY : 0.5)
                    }
                )
            } else if (dragStartBounds.value) {
                dragRotateCenter.value = {
                    x: dragStartBounds.value.x + dragStartBounds.value.width / 2,
                    y: dragStartBounds.value.y + dragStartBounds.value.height / 2
                }
            }
            dragStartAngle.value =
                (Math.atan2(worldPoint.y - dragRotateCenter.value.y, worldPoint.x - dragRotateCenter.value.x) * 180) / Math.PI
            return
        }
        if (['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'].includes(handleAttr)) {
            activeInteraction.value = 'scale'
            dragHandle.value = handleAttr
            dragStartPointer.value = worldPoint
            captureObjectDragStarts()
            return
        }
    }

    // 2. Clicked an object
    const objectG = target?.closest('[data-object-id]') as SVGGraphicsElement | null
    const objectId = objectG?.getAttribute('data-object-id')

    if (objectId) {
        const clickedObj = evaluatedObjects.value.find(o => o.id === objectId)
        if (!clickedObj) return

        if (event.shiftKey || event.ctrlKey || event.metaKey) {
            if (selectedIds.value.includes(objectId)) {
                selectedIds.value = selectedIds.value.filter(id => id !== objectId)
            } else {
                selectedIds.value = [...selectedIds.value, objectId]
            }
        } else if (!selectedIds.value.includes(objectId)) {
            selectedIds.value = [objectId]
        }
        selectedKeyframeId.value = null
        selectedCameraKeyframeId.value = null

        const isLocked = sceneHasHierarchy.value
            ? isAncestorLocked(clickedObj, evaluatedObjects.value)
            : clickedObj.locked
        if (isLocked) {
            showNotice(`"${clickedObj.name}" is locked`)
            return
        }

        preDragHistoryClips.value = sequence.value.clips.map(cloneClip)
        dragDidMutate.value = false
        activeInteraction.value = 'move'
        dragStartPointer.value = worldPoint
        captureObjectDragStarts()
        return
    }

    // 3. Clicked empty canvas: marquee selection & deselect
    selectedIds.value = []
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    activeInteraction.value = 'marquee'
    marqueeStart.value = worldPoint
    marqueeBox.value = { x: worldPoint.x, y: worldPoint.y, width: 0, height: 0 }
}

function captureObjectDragStarts() {
    dragStartObjectStates.value.clear()
    dragStartSnapshot.value = evaluatedObjects.value.map(o => ({ ...o }))
    dragStartBounds.value = selectionBounds.value ? { ...selectionBounds.value } : null

    if (sceneHasHierarchy.value) {
        dragTopMostIds.value = filterTopMostSelectedIds(selectedIds.value, dragStartSnapshot.value).filter(id => {
            const obj = dragStartSnapshot.value.find(o => o.id === id)
            return Boolean(obj && !isAncestorLocked(obj, dragStartSnapshot.value))
        })
        return
    }

    dragTopMostIds.value = []
    for (const id of selectedIds.value) {
        const obj = evaluatedObjects.value.find(o => o.id === id)
        if (!obj || obj.locked) continue
        dragStartObjectStates.value.set(id, { ...obj })

        for (const descId of getDescendantIds(id, evaluatedObjects.value)) {
            const member = evaluatedObjects.value.find(o => o.id === descId)
            if (member) {
                dragStartObjectStates.value.set(member.id, { ...member })
            }
        }
    }
}

function collectTransformUpdates(transformed: DesignerObject[], topIds: string[]): Map<string, Partial<DesignerObject>> {
    const topSet = new Set(topIds)
    const batch = new Map<string, Partial<DesignerObject>>()
    for (const item of transformed) {
        if (!topSet.has(item.id)) continue
        batch.set(item.id, {
            x: item.x,
            y: item.y,
            rotation: item.rotation,
            scaleX: item.scaleX,
            scaleY: item.scaleY
        })
    }
    return batch
}

function handleCanvasPointerMove(event: PointerEvent) {
    const canvasEl = canvasCompRef.value?.getCanvasElement()
    if (!canvasEl || !activeInteraction.value) return

    if (activeInteraction.value === 'pan') {
        const dx = event.clientX - dragStartPointer.value.x
        const dy = event.clientY - dragStartPointer.value.y
        offset.value = {
            x: dragStartOffset.value.x + dx,
            y: dragStartOffset.value.y + dy
        }
        return
    }

    const rect = canvasEl.getBoundingClientRect()
    const currentWorld = screenToSceneWorld(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        offset.value,
        zoom.value,
        evaluatedCamera.value,
        activeScene.value.width,
        activeScene.value.height,
        cameraViewEnabled.value
    )

    if (activeInteraction.value === 'draw' && draft.value?.kind === 'freeform') {
        draft.value.points.push(currentWorld)
        return
    }

    if (activeInteraction.value === 'pen' && draft.value?.anchors) {
        const lastAnchor = draft.value.anchors[draft.value.anchors.length - 1]
        if (lastAnchor) {
            const hx = currentWorld.x - lastAnchor.x
            const hy = currentWorld.y - lastAnchor.y
            lastAnchor.handleOut = { x: hx, y: hy }
            lastAnchor.handleIn = { x: -hx, y: -hy }
        }
        return
    }

    if (activeInteraction.value === 'marquee' && marqueeStart.value) {
        marqueeBox.value = {
            x: Math.min(marqueeStart.value.x, currentWorld.x),
            y: Math.min(marqueeStart.value.y, currentWorld.y),
            width: Math.abs(currentWorld.x - marqueeStart.value.x),
            height: Math.abs(currentWorld.y - marqueeStart.value.y)
        }
        return
    }

    const dx = currentWorld.x - dragStartPointer.value.x
    const dy = currentWorld.y - dragStartPointer.value.y
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return

    dragDidMutate.value = true

    if (sceneHasHierarchy.value) {
        if (activeInteraction.value === 'move') {
            const transformed = applyCollectiveWorldTranslation(
                dragStartSnapshot.value,
                dragStartSnapshot.value,
                dragTopMostIds.value,
                dx,
                dy
            )
            applyBatchObjectPropertyUpdates(collectTransformUpdates(transformed, dragTopMostIds.value))
            return
        }

        if (activeInteraction.value === 'scale' && dragStartBounds.value && dragHandle.value) {
            const b = dragStartBounds.value
            const handle = dragHandle.value
            const anchorX = handle.includes('w') ? b.x + b.width : handle.includes('e') ? b.x : b.x + b.width / 2
            const anchorY = handle.includes('n') ? b.y + b.height : handle.includes('s') ? b.y : b.y + b.height / 2

            const newW = handle.includes('e')
                ? Math.max(10, b.width + dx)
                : handle.includes('w')
                    ? Math.max(10, b.width - dx)
                    : b.width
            const newH = handle.includes('s')
                ? Math.max(10, b.height + dy)
                : handle.includes('n')
                    ? Math.max(10, b.height - dy)
                    : b.height

            const sx = newW / Math.max(1, b.width)
            const sy = newH / Math.max(1, b.height)
            const worldScaleMat = makeWorldScaleMatrixAround(anchorX, anchorY, sx, sy)
            const transformed = applyCollectiveWorldMatrixDelta(
                dragStartSnapshot.value,
                dragStartSnapshot.value,
                dragTopMostIds.value,
                worldScaleMat
            )
            applyBatchObjectPropertyUpdates(collectTransformUpdates(transformed, dragTopMostIds.value))
            return
        }

        if (activeInteraction.value === 'rotate') {
            const currentAngle =
                (Math.atan2(currentWorld.y - dragRotateCenter.value.y, currentWorld.x - dragRotateCenter.value.x) * 180) / Math.PI
            const angleDiff = currentAngle - dragStartAngle.value

            if (dragTopMostIds.value.length === 1) {
                const orig = dragStartSnapshot.value.find(o => o.id === dragTopMostIds.value[0])
                if (orig) {
                    updateObjectInScene(orig.id, { rotation: Math.round((orig.rotation + angleDiff) % 360) })
                }
                return
            }

            const worldRotMat = makeWorldRotationMatrixAround(
                dragRotateCenter.value.x,
                dragRotateCenter.value.y,
                angleDiff
            )
            const transformed = applyCollectiveWorldMatrixDelta(
                dragStartSnapshot.value,
                dragStartSnapshot.value,
                dragTopMostIds.value,
                worldRotMat
            )
            applyBatchObjectPropertyUpdates(collectTransformUpdates(transformed, dragTopMostIds.value))
            return
        }
        return
    }

    if (activeInteraction.value === 'move') {
        const batch = new Map<string, Partial<DesignerObject>>()
        for (const [id, startObj] of dragStartObjectStates.value.entries()) {
            batch.set(id, { x: startObj.x + dx, y: startObj.y + dy })
        }
        applyBatchObjectPropertyUpdates(batch)
    } else if (activeInteraction.value === 'scale' && selectionBounds.value && dragHandle.value) {
        const handle = dragHandle.value
        const batch = new Map<string, Partial<DesignerObject>>()
        for (const [id, startObj] of dragStartObjectStates.value.entries()) {
            let scaleX = startObj.scaleX
            let scaleY = startObj.scaleY

            if (handle.includes('e')) scaleX = Math.max(0.1, startObj.scaleX + dx / 100)
            if (handle.includes('w')) scaleX = Math.max(0.1, startObj.scaleX - dx / 100)
            if (handle.includes('s')) scaleY = Math.max(0.1, startObj.scaleY + dy / 100)
            if (handle.includes('n')) scaleY = Math.max(0.1, startObj.scaleY - dy / 100)

            batch.set(id, { scaleX, scaleY })
        }
        applyBatchObjectPropertyUpdates(batch)
    } else if (activeInteraction.value === 'rotate' && selectionBounds.value) {
        const centerX = selectionBounds.value.x + selectionBounds.value.width / 2
        const centerY = selectionBounds.value.y + selectionBounds.value.height / 2
        const angleRad = Math.atan2(currentWorld.y - centerY, currentWorld.x - centerX)
        const angleDeg = Math.round((angleRad * 180) / Math.PI + 90)

        const batch = new Map<string, Partial<DesignerObject>>()
        for (const [id, startObj] of dragStartObjectStates.value.entries()) {
            batch.set(id, { rotation: (startObj.rotation + angleDeg) % 360 })
        }
        applyBatchObjectPropertyUpdates(batch)
    }
}

function handleCanvasPointerUp() {
    if (activeInteraction.value === 'draw' && draft.value?.kind === 'freeform') {
        finishDraft()
        return
    }

    if (activeInteraction.value === 'marquee' && marqueeBox.value) {
        const box = marqueeBox.value
        if (box.width > 4 || box.height > 4) {
            const inside = evaluatedObjects.value.filter(o => {
                if (o.kind === 'group' || o.hidden) return false
                const b = computeMultiBounds([o], evaluatedObjects.value, sceneHasHierarchy.value)
                if (!b) return false
                return (
                    b.x >= box.x &&
                    b.y >= box.y &&
                    b.x + b.width <= box.x + box.width &&
                    b.y + b.height <= box.y + box.height
                )
            })
            selectedIds.value = inside.map(o => o.id)
        }
        marqueeBox.value = null
        marqueeStart.value = null
    }

    if (dragDidMutate.value && preDragHistoryClips.value) {
        history.record(
            preDragHistoryClips.value,
            sequence.value.activeClipId,
            selectedIds.value,
            currentFrame.value,
            'Canvas Transform',
            clonePresets(presets.value)
        )
        syncHistoryState()
    }

    preDragHistoryClips.value = null
    dragDidMutate.value = false
    activeInteraction.value = null
    dragHandle.value = null
    dragStartObjectStates.value.clear()
    dragStartSnapshot.value = []
    dragTopMostIds.value = []
    dragStartBounds.value = null
}

function zoomAt(factor: number, clientX: number, clientY: number) {
    const el = canvasCompRef.value?.getCanvasElement()
    const nextZoom = Math.max(0.1, Math.min(5, zoom.value * factor))
    if (!el) {
        zoom.value = Math.round(nextZoom * 100) / 100
        return
    }
    const rect = el.getBoundingClientRect()
    const px = clientX - rect.left
    const py = clientY - rect.top
    const stagePt = screenToWorld({ x: px, y: py }, offset.value, zoom.value)

    zoom.value = Math.round(nextZoom * 1000) / 1000
    offset.value = {
        x: px - stagePt.x * zoom.value,
        y: py - stagePt.y * zoom.value
    }
}

function handleCanvasWheel(event: WheelEvent) {
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
    zoomAt(factor, event.clientX, event.clientY)
}

function zoomByFactor(factor: number) {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) {
        zoom.value = Math.max(0.1, Math.min(5, Math.round(zoom.value * factor * 100) / 100))
        return
    }
    const rect = el.getBoundingClientRect()
    zoomAt(factor, rect.left + rect.width / 2, rect.top + rect.height / 2)
}

function resetZoom() {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) {
        zoom.value = 1
        return
    }
    const rect = el.getBoundingClientRect()
    zoomAt(1 / Math.max(0.05, zoom.value), rect.left + rect.width / 2, rect.top + rect.height / 2)
}

function fitCenter() {
    centerCanvasView()
}

function centerCanvasView() {
    const el = canvasCompRef.value?.getCanvasElement()
    if (!el) {
        zoom.value = 0.85
        offset.value = { x: 100, y: 40 }
        return
    }
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const fitScale = Math.min(
        (rect.width - 80) / Math.max(100, activeScene.value.width),
        (rect.height - 60) / Math.max(100, activeScene.value.height),
        1
    )
    const cleanZoom = Math.max(0.2, Math.round(fitScale * 100) / 100)
    zoom.value = cleanZoom
    offset.value = {
        x: Math.round((rect.width - activeScene.value.width * cleanZoom) / 2),
        y: Math.round((rect.height - activeScene.value.height * cleanZoom) / 2)
    }
}

// --- Collapsible & Resizable Panel Controls ---
function toggleFullCanvas() {
    uiPrefs.value.isFullCanvas = !uiPrefs.value.isFullCanvas
    showNotice(uiPrefs.value.isFullCanvas ? 'Full Canvas view enabled (Tab to restore)' : 'Restored workspace panels')
}

function togglePanel(key: 'showLeftPanel' | 'showRightPanel' | 'showTimeline' | 'showClipNavigator') {
    if (uiPrefs.value.isFullCanvas) {
        uiPrefs.value.isFullCanvas = false
        uiPrefs.value[key] = true
    } else {
        uiPrefs.value[key] = !uiPrefs.value[key]
    }
}

function startPanelResize(target: 'left' | 'right' | 'timeline', event: PointerEvent) {
    event.preventDefault()
    const startX = event.clientX
    const startY = event.clientY
    const origLeft = uiPrefs.value.leftPanelWidth
    const origRight = uiPrefs.value.rightPanelWidth
    const origTimeline = uiPrefs.value.timelineHeight

    function onMove(ev: PointerEvent) {
        if (target === 'left') {
            uiPrefs.value.leftPanelWidth = Math.min(380, Math.max(180, origLeft + (ev.clientX - startX)))
        } else if (target === 'right') {
            uiPrefs.value.rightPanelWidth = Math.min(420, Math.max(220, origRight - (ev.clientX - startX)))
        } else {
            uiPrefs.value.timelineHeight = Math.min(380, Math.max(130, origTimeline - (ev.clientY - startY)))
        }
    }

    function onUp() {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
}

// --- Canvas Right-Click Context Menu ---
const canvasContextMenu = ref<{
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

function handleCanvasContextMenu(event: MouseEvent) {
    const objId = (event.target as Element | null)?.closest('[data-object-id]')?.getAttribute('data-object-id') || null
    if (objId && !selectedIds.value.includes(objId)) {
        handleSelectObject(objId, false)
    }
    canvasContextMenu.value = {
        visible: true,
        x: event.clientX,
        y: event.clientY,
        objectId: objId
    }
}

const canvasContextMenuItems = computed<ContextMenuItem[]>(() => {
    const objId = canvasContextMenu.value.objectId
    if (objId) {
        const obj = objects.value.find(o => o.id === objId)
        const hasParent = obj ? getObjectParentId(obj) !== null : false
        return [
            { id: 'add-keyframe', label: `Add Keyframe @ F${currentFrame.value}`, icon: 'diamond', shortcut: 'K' },
            { id: 'copy-pose', label: 'Copy Pose', icon: 'content_copy', shortcut: 'Ctrl+Shift+C' },
            { id: 'paste-pose', label: 'Paste Pose Here', icon: 'content_paste', disabled: poseClipboard.value.length === 0 },
            { id: 'div-obj', divider: true },
            { id: 'duplicate', label: 'Duplicate Object', icon: 'control_point_duplicate', shortcut: 'Ctrl+D' },
            { id: 'parent-last', label: 'Parent Selection to Last', icon: 'account_tree', shortcut: 'Ctrl+P', disabled: selectedIds.value.length < 2 },
            { id: 'unparent', label: 'Move to Root', icon: 'subdirectory_arrow_left', shortcut: 'Ctrl+Shift+P', disabled: !hasParent },
            { id: 'div-z', divider: true },
            { id: 'bring-front', label: 'Bring to Front', icon: 'flip_to_front' },
            { id: 'send-back', label: 'Send to Back', icon: 'flip_to_back' },
            { id: 'div-del', divider: true },
            { id: 'delete', label: 'Delete Object', icon: 'delete', shortcut: 'Del', danger: true }
        ]
    }
    return [
        { id: 'add-object', label: 'Add Object to Scene...', icon: 'add_box', shortcut: 'N' },
        { id: 'add-cam-kf', label: `Add Camera Keyframe @ F${currentFrame.value}`, icon: 'videocam' },
        { id: 'paste-pose', label: 'Paste Pose at Playhead', icon: 'content_paste', disabled: poseClipboard.value.length === 0 },
        { id: 'div-view', divider: true },
        { id: 'select-all', label: 'Select All Objects', icon: 'select_all', shortcut: 'Ctrl+A', disabled: objects.value.length === 0 },
        { id: 'fit-scene', label: 'Fit Scene to View', icon: 'fit_screen', shortcut: 'F' },
        { id: 'reset-zoom', label: 'Reset Zoom (100%)', icon: 'zoom_in' }
    ]
})

function handleCanvasContextMenuSelect(actionId: string) {
    const objId = canvasContextMenu.value.objectId
    canvasContextMenu.value.visible = false
    if (actionId === 'add-keyframe') addOrUpdateKeyframe(objId ?? undefined)
    else if (actionId === 'add-cam-kf') addOrUpdateCameraKeyframe()
    else if (actionId === 'copy-pose') handleCopyPose()
    else if (actionId === 'paste-pose') handlePastePose()
    else if (actionId === 'duplicate' && objId) handleDuplicateObject(objId)
    else if (actionId === 'parent-last') handleParentSelectionToLast()
    else if (actionId === 'unparent') handleUnparentSelection()
    else if (actionId === 'bring-front' && objId) handleBringToFront(objId)
    else if (actionId === 'send-back' && objId) handleSendToBack(objId)
    else if (actionId === 'delete' && objId) handleDeleteObject(objId)
    else if (actionId === 'add-object') isAddDialogOpen.value = true
    else if (actionId === 'select-all') selectedIds.value = objects.value.filter(o => o.kind !== 'group').map(o => o.id)
    else if (actionId === 'fit-scene') fitCenter()
    else if (actionId === 'reset-zoom') resetZoom()
}

// --- Unified Menu Bar Dispatcher ---
function handleMenuAction(actionId: string) {
    switch (actionId) {
        case 'file:new':
            handleNewProject()
            break
        case 'file:open':
            handleOpenProjectClick()
            break
        case 'file:save':
            handleSaveProject()
            break
        case 'file:import-svg':
            svgFileInput.value?.click()
            break
        case 'file:import-image':
            imageObjectFileInput.value?.click()
            break
        case 'file:import-ffobj':
            ffobjFileInput.value?.click()
            break
        case 'file:export':
            isExportModalOpen.value = true
            break
        case 'file:settings':
        case 'help:settings':
            isSettingsModalOpen.value = true
            break
        case 'file:welcome':
            emit('switch-mode', 'welcome')
            break
        case 'edit:undo':
            handleUndo()
            break
        case 'edit:redo':
            handleRedo()
            break
        case 'edit:copy-pose':
            handleCopyPose()
            break
        case 'edit:paste-pose':
            handlePastePose()
            break
        case 'edit:duplicate':
        case 'object:duplicate':
            if (selectedIds.value.length > 0) handleDuplicateObject(selectedIds.value[0])
            break
        case 'edit:select-all':
            selectedIds.value = objects.value.filter(o => o.kind !== 'group').map(o => o.id)
            break
        case 'edit:deselect':
            selectedIds.value = []
            selectedKeyframeId.value = null
            selectedCameraKeyframeId.value = null
            break
        case 'edit:delete':
        case 'object:delete':
            deleteCurrentSelection()
            break
        case 'view:zoom-in':
            zoomByFactor(1.2)
            break
        case 'view:zoom-out':
            zoomByFactor(1 / 1.2)
            break
        case 'view:fit-scene':
            fitCenter()
            break
        case 'view:reset-zoom':
            resetZoom()
            break
        case 'view:toggle-left':
            togglePanel('showLeftPanel')
            break
        case 'view:toggle-right':
            togglePanel('showRightPanel')
            break
        case 'view:toggle-timeline':
            togglePanel('showTimeline')
            break
        case 'view:toggle-clips':
            togglePanel('showClipNavigator')
            break
        case 'view:full-canvas':
            toggleFullCanvas()
            break
        case 'object:add':
            isAddDialogOpen.value = true
            break
        case 'object:parent-last':
            handleParentSelectionToLast()
            break
        case 'object:unparent':
            handleUnparentSelection()
            break
        case 'object:bring-front':
            if (selectedIds.value[0]) handleBringToFront(selectedIds.value[0])
            break
        case 'object:send-back':
            if (selectedIds.value[0]) handleSendToBack(selectedIds.value[0])
            break
        case 'anim:play-pause':
            if (isPlaying.value || isSequencePlaying.value) handlePause()
            else handlePlay()
            break
        case 'anim:stop':
            handleStop()
            break
        case 'anim:prev-frame':
            handlePrevFrame()
            break
        case 'anim:next-frame':
            handleNextFrame()
            break
        case 'anim:prev-keyframe':
            handlePrevKeyframe()
            break
        case 'anim:next-keyframe':
            handleNextKeyframe()
            break
        case 'anim:add-keyframe':
            addOrUpdateKeyframe()
            break
        case 'anim:delete-keyframe':
            if (selectedCameraKeyframeId.value) deleteCameraKeyframe(selectedCameraKeyframeId.value)
            else deleteKeyframe(selectedKeyframeId.value ?? undefined)
            break
        case 'anim:toggle-onion':
            onionSkinEnabled.value = !onionSkinEnabled.value
            break
        case 'anim:toggle-autokey':
            autoKeyEnabled.value = !autoKeyEnabled.value
            break
        case 'anim:toggle-camera':
            cameraViewEnabled.value = !cameraViewEnabled.value
            break
        case 'scene:add-clip':
            handleAddClip()
            break
        case 'scene:dup-clip':
            handleDuplicateClip(activeClip.value.id)
            break
        case 'scene:play-sequence':
            handleToggleSequencePlay()
            break
        case 'scene:open-props':
            uiPrefs.value.isFullCanvas = false
            uiPrefs.value.showRightPanel = true
            inspectorTab.value = 'scene'
            break
        case 'scene:delete-clip':
            handleDeleteClip(activeClip.value.id)
            break
        case 'help:shortcuts':
            isShortcutsModalOpen.value = true
            break
    }
}

function deleteCurrentSelection() {
    if (selectedCameraKeyframeId.value) {
        deleteCameraKeyframe(selectedCameraKeyframeId.value)
        return
    }
    if (selectedKeyframeId.value) {
        deleteKeyframe(selectedKeyframeId.value)
        return
    }
    if (selectedIds.value.length === 0) return
    const ids = [...selectedIds.value]
    pushHistory('Delete Selected Object(s)')
    const toRemove = new Set<string>(ids)
    for (const id of ids) {
        for (const d of getDescendantIds(id, objects.value)) {
            toRemove.add(d)
        }
    }
    updateActiveScene(scene => ({
        ...scene,
        objects: scene.objects.filter(o => !toRemove.has(o.id)),
        animation: {
            ...scene.animation,
            tracks: scene.animation.tracks.filter(t => !toRemove.has(t.objectId))
        }
    }))
    selectedIds.value = []
}

// --- Keyboard Events (Guarded by props.isActive so inactive app never intercepts keys) ---
function handleKeyDown(event: KeyboardEvent) {
    if (!props.isActive) return

    const target = event.target as HTMLElement | null
    if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
    ) {
        return
    }

    const hasMod = event.ctrlKey || event.metaKey || event.altKey

    if (event.code === 'Space') {
        event.preventDefault()
        spacePressed.value = true
        if (!activeInteraction.value) {
            if (isPlaying.value || isSequencePlaying.value) {
                handlePause()
            } else {
                handlePlay()
            }
        }
        return
    }

    if (event.code === 'Tab') {
        event.preventDefault()
        toggleFullCanvas()
        return
    }

    if (event.code === 'Escape') {
        canvasContextMenu.value.visible = false
        if (draft.value) {
            cancelDraft()
        } else if (selectedIds.value.length > 0 || selectedKeyframeId.value || selectedCameraKeyframeId.value) {
            selectedIds.value = []
            selectedKeyframeId.value = null
            selectedCameraKeyframeId.value = null
        } else if (uiPrefs.value.isFullCanvas) {
            uiPrefs.value.isFullCanvas = false
        }
        return
    }

    if (event.code === 'Enter' && draft.value) {
        event.preventDefault()
        finishDraft()
        return
    }

    if (event.code === 'ArrowLeft') {
        event.preventDefault()
        if (event.ctrlKey || event.metaKey) handlePrevKeyframe()
        else handlePrevFrame()
        return
    }

    if (event.code === 'ArrowRight') {
        event.preventDefault()
        if (event.ctrlKey || event.metaKey) handleNextKeyframe()
        else handleNextFrame()
        return
    }

    if (event.code === 'Home') {
        event.preventDefault()
        handleFirstFrame()
        return
    }

    if (event.code === 'End') {
        event.preventDefault()
        handleLastFrame()
        return
    }

    if (event.code === 'Delete' || event.code === 'Backspace') {
        event.preventDefault()
        deleteCurrentSelection()
        return
    }

    // Alt Combos
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.code === 'BracketLeft') {
            event.preventDefault()
            handlePrevKeyframe()
        } else if (event.code === 'BracketRight') {
            event.preventDefault()
            handleNextKeyframe()
        }
        return
    }

    // Plain single-key studio shortcuts
    if (!hasMod) {
        const key = event.key.toLowerCase()
        if (key === 'v') activeTool.value = 'select'
        else if (key === 'p') activeTool.value = 'pen'
        else if (key === 'b') activeTool.value = 'freeform'
        else if (key === 'h') activeTool.value = 'pan'
        else if (key === 'n') isAddDialogOpen.value = true
        else if (key === 'k') {
            event.preventDefault()
            addOrUpdateKeyframe()
        } else if (key === 'f') {
            event.preventDefault()
            fitCenter()
        } else if (event.key === '[') {
            togglePanel('showLeftPanel')
        } else if (event.key === ']') {
            togglePanel('showRightPanel')
        } else if (key === 't') {
            togglePanel('showTimeline')
        } else if (key === 'c') {
            togglePanel('showClipNavigator')
        } else if (event.key === ',') {
            handlePrevFrame()
        } else if (event.key === '.') {
            handleNextFrame()
        } else if (event.key === '?') {
            isShortcutsModalOpen.value = true
        }
        return
    }

    // Ctrl / Meta Combos
    if (event.ctrlKey || event.metaKey) {
        const k = event.key.toLowerCase()
        if (k === 'z') {
            event.preventDefault()
            if (event.shiftKey) handleRedo()
            else handleUndo()
        } else if (k === 'y') {
            event.preventDefault()
            handleRedo()
        } else if (k === 'd') {
            event.preventDefault()
            if (selectedIds.value.length > 0) handleDuplicateObject(selectedIds.value[0])
        } else if (k === 'p') {
            event.preventDefault()
            if (event.shiftKey) handleUnparentSelection()
            else handleParentSelectionToLast()
        } else if (k === 'c' && event.shiftKey) {
            event.preventDefault()
            handleCopyPose()
        } else if (k === 'v' && event.shiftKey) {
            event.preventDefault()
            handlePastePose()
        } else if (k === 'a') {
            event.preventDefault()
            if (event.shiftKey) selectedIds.value = []
            else selectedIds.value = objects.value.filter(o => o.kind !== 'group').map(o => o.id)
        } else if (k === 'n') {
            event.preventDefault()
            handleNewProject()
        } else if (k === 'o') {
            event.preventDefault()
            handleOpenProjectClick()
        } else if (k === 's') {
            event.preventDefault()
            handleSaveProject()
        } else if (k === 'e') {
            event.preventDefault()
            isExportModalOpen.value = true
        } else if (k === '=' || k === '+') {
            event.preventDefault()
            zoomByFactor(1.2)
        } else if (k === '-') {
            event.preventDefault()
            zoomByFactor(1 / 1.2)
        }
    }
}

function handleKeyUp(event: KeyboardEvent) {
    if (!props.isActive) return
    if (event.code === 'Space') {
        spacePressed.value = false
    }
}

// --- Undo / Redo ---
function handleUndo() {
    stopAnyPlayback()
    const record = history.undo(
        sequence.value.clips,
        sequence.value.activeClipId,
        selectedIds.value,
        currentFrame.value,
        clonePresets(presets.value)
    )
    if (!record) return

    unkeyedOverrides.value.clear()
    sequence.value = {
        ...sequence.value,
        clips: record.clips,
        activeClipId: record.activeClipId
    }
    if (record.presets !== undefined) {
        presets.value = clonePresets(record.presets)
    }
    selectedIds.value = record.selectedIds
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    currentFrame.value = record.currentFrame
    syncHistoryState()
    showNotice(`Undo: ${record.description}`)
}

function handleRedo() {
    stopAnyPlayback()
    const record = history.redo(
        sequence.value.clips,
        sequence.value.activeClipId,
        selectedIds.value,
        currentFrame.value,
        clonePresets(presets.value)
    )
    if (!record) return

    unkeyedOverrides.value.clear()
    sequence.value = {
        ...sequence.value,
        clips: record.clips,
        activeClipId: record.activeClipId
    }
    if (record.presets !== undefined) {
        presets.value = clonePresets(record.presets)
    }
    selectedIds.value = record.selectedIds
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    currentFrame.value = record.currentFrame
    syncHistoryState()
    showNotice(`Redo: ${record.description}`)
}

// --- Independent Project Lifecycle & Persistence ---
function handleNewProject() {
    stopAnyPlayback()
    projectName.value = 'Untitled Animation Studio'
    sequence.value = createDefaultSequence()
    presets.value = []
    const firstClip = sequence.value.clips[0]
    unkeyedOverrides.value.clear()
    selectedIds.value = []
    selectedKeyframeId.value = null
    selectedCameraKeyframeId.value = null
    history.clear()
    syncHistoryState()
    if (firstClip) {
        switchClipInternal(firstClip.id, firstClip.scene.animation.startFrame)
    }
    nextTick(() => centerCanvasView())
    showNotice('Created new Animator project')
}

function handleSaveProject() {
    const filename = `${projectName.value.toLowerCase().replace(/\s+/g, '_') || 'softani_project'}.ffproj`
    exportStudioProjectArchive(sequence.value, projectName.value, filename, undefined, presets.value)
    showNotice('Project archive (.ffproj) saved')
}

function handleOpenProjectClick() {
    projectFileInput.value?.click()
}

async function handleProjectFileSelect(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    try {
        stopAnyPlayback()
        const parsed = await parseProjectJson(file)
        pushHistory('Open Project')

        if (parsed.projectName) projectName.value = parsed.projectName
        presets.value = parsed.presets ? clonePresets(parsed.presets) : []

        if (parsed.sequence && parsed.sequence.clips.length > 0) {
            sequence.value = parsed.sequence
        } else {
            sequence.value = createDefaultSequence(
                migrateLegacyGroupsToHierarchy(parsed.objects),
                parsed.animations,
                parsed.animationSettings
            )
        }

        const firstClip = sequence.value.clips.find(c => c.id === sequence.value.activeClipId) ?? sequence.value.clips[0]
        switchClipInternal(firstClip.id, firstClip.scene.animation.startFrame)
        centerCanvasView()
        showNotice(`Loaded "${projectName.value}" (${sequence.value.clips.length} clip${sequence.value.clips.length === 1 ? '' : 's'})`)
    } catch (e) {
        alert('Failed to load project: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
        input.value = ''
    }
}

async function handleExecuteExport(options: AnimationExportOptions) {
    isExporting.value = true
    exportProgress.value = 0
    exportStatus.value = 'Preparing export...'

    try {
        if (options.format === 'project') {
            handleSaveProject()
            isExportModalOpen.value = false
            return
        }

        const targetClips = options.scope === 'sequence' ? sequence.value.clips : [activeClip.value]

        if (options.format === 'webm') {
            exportStatus.value = `Encoding ${options.scope === 'sequence' ? 'sequence' : activeClip.value.name} to WebM...`
            const blob = await recordClipsToWebM(
                targetClips,
                options.width,
                options.height,
                sequence.value.assets,
                (pct, status) => {
                    exportProgress.value = pct
                    exportStatus.value = status || `Encoding video: ${pct}%`
                }
            )
            const slug = projectName.value.toLowerCase().replace(/\s+/g, '_') || 'animation'
            downloadBlob(blob, `${slug}.webm`)
            showNotice('WebM video exported!')
            isExportModalOpen.value = false
        } else if (options.format === 'png-sequence') {
            exportStatus.value = 'Rendering PNG frames...'
            let totalFrames = 0
            for (const c of targetClips) {
                totalFrames += Math.max(1, c.scene.animation.endFrame - c.scene.animation.startFrame + 1)
            }

            let exportedCount = 0
            for (let cIdx = 0; cIdx < targetClips.length; cIdx += 1) {
                const clip = targetClips[cIdx]
                const start = clip.scene.animation.startFrame
                const end = Math.max(start, clip.scene.animation.endFrame)
                for (let f = start; f <= end; f += 1) {
                    const blob = await renderSceneFrameToPngBlob(
                        clip.scene,
                        f,
                        options.width,
                        options.height,
                        sequence.value.assets
                    )
                    exportedCount += 1
                    const filename = targetClips.length > 1
                        ? `clip_${cIdx + 1}_frame_${String(f).padStart(4, '0')}.png`
                        : `frame_${String(f).padStart(4, '0')}.png`
                    downloadBlob(blob, filename)

                    exportProgress.value = Math.round((exportedCount / Math.max(1, totalFrames)) * 100)
                    exportStatus.value = `Exporting frame ${exportedCount} of ${totalFrames}...`
                }
            }

            showNotice('PNG sequence exported!')
            isExportModalOpen.value = false
        }
    } catch (e) {
        alert('Export failed: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
        isExporting.value = false
        exportProgress.value = 0
        exportStatus.value = ''
    }
}

const activeClipDurationDisplay = computed(() =>
    `${Math.round(computeClipDurationSeconds(activeClip.value) * 10) / 10}s`
)

const activeClipIndex = computed(() => {
    const idx = sequence.value.clips.findIndex(c => c.id === activeClip.value.id)
    return idx === -1 ? 1 : idx + 1
})

const canParentSelection = computed(() => selectedIds.value.length >= 2)
const canUnparentSelection = computed(() =>
    selectedObjects.value.some(o => getObjectParentId(o) !== null)
)
</script>

<template>
    <div class="flex h-screen flex-col bg-background text-text select-none overflow-hidden">
        <!-- 1. Compact Studio Menu Bar -->
        <CompAnimatorMenuBar
            :project-name="projectName"
            :active-clip-name="`${activeClip.name} (${activeClipDurationDisplay})`"
            :can-undo="canUndo"
            :can-redo="canRedo"
            :has-selection="selectedIds.length > 0"
            :can-parent-selection="canParentSelection"
            :can-unparent-selection="canUnparentSelection"
            :can-delete-clip="sequence.clips.length > 1"
            :has-clipboard-pose="poseClipboard.length > 0"
            :has-selected-keyframe="Boolean(selectedKeyframeId || selectedCameraKeyframeId)"
            :is-playing="isPlaying"
            :is-sequence-playing="isSequencePlaying"
            :onion-skin-enabled="onionSkinEnabled"
            :auto-key="autoKeyEnabled"
            :camera-view-enabled="cameraViewEnabled"
            :current-frame="currentFrame"
            :total-frames="settings.totalFrames"
            :fps="settings.fps"
            :ui-prefs="uiPrefs"
            :notice="notice"
            @update:project-name="projectName = $event"
            @action="handleMenuAction"
            @switch-mode="emit('switch-mode', $event)"
        />

        <!-- 2. Clip Sequence Navigator (Compact & Collapsible, hidden only in Full Canvas) -->
        <CompClipNavigator
            v-if="uiPrefs.showClipNavigator && !uiPrefs.isFullCanvas"
            :clips="sequence.clips"
            :active-clip-id="activeClip.id"
            :assets="sequence.assets"
            :current-frame="currentFrame"
            :is-sequence-playing="isSequencePlaying"
            :compact="uiPrefs.clipNavigatorCompact"
            @select-clip="handleSelectClip"
            @add-clip="handleAddClip"
            @duplicate-clip="handleDuplicateClip"
            @rename-clip="handleRenameClip"
            @delete-clip="handleDeleteClip"
            @reorder-clip="handleReorderClip"
            @move-clip-step="handleReorderClipStep"
            @open-clip-properties="handleOpenClipProperties"
            @toggle-sequence-play="handleToggleSequencePlay"
            @toggle-compact="uiPrefs.clipNavigatorCompact = !uiPrefs.clipNavigatorCompact"
        />

        <!-- 3. Slim Contextual Drawing & View Strip -->
        <CompAnimatorToolbar
            v-if="!uiPrefs.isFullCanvas"
            :tool="activeTool"
            :is-drawing="Boolean(draft)"
            :freeform-quality="freeformQuality"
            :onion-skin-enabled="onionSkinEnabled"
            :auto-key="autoKeyEnabled"
            :camera-view-enabled="cameraViewEnabled"
            :zoom="zoom"
            :clip-navigator-visible="uiPrefs.showClipNavigator"
            :active-clip-index="activeClipIndex"
            :clip-count="sequence.clips.length"
            @tool-change="activeTool = $event"
            @update:freeform-quality="freeformQuality = $event"
            @request-add="isAddDialogOpen = true"
            @finish-drawing="finishDraft"
            @cancel-drawing="cancelDraft"
            @toggle-onion-skin="onionSkinEnabled = !onionSkinEnabled"
            @toggle-auto-key="autoKeyEnabled = !autoKeyEnabled"
            @toggle-camera-view="cameraViewEnabled = !cameraViewEnabled"
            @toggle-clip-navigator="uiPrefs.showClipNavigator = !uiPrefs.showClipNavigator"
            @zoom-in="zoomByFactor(1.2)"
            @zoom-out="zoomByFactor(1 / 1.2)"
            @reset-zoom="resetZoom"
            @fit-view="fitCenter"
        />

        <!-- 4. Middle Body: Collapsible & Resizable Left Hierarchy | Maximized Center Canvas | Collapsible & Resizable Right Inspector -->
        <div class="flex min-h-0 flex-1 overflow-hidden">
            <!-- Left Panel: Active Scene Object Hierarchy -->
            <template v-if="!uiPrefs.isFullCanvas">
                <template v-if="uiPrefs.showLeftPanel">
                    <CompObjectTree
                        :objects="objects"
                        :selected-ids="selectedIds"
                        hierarchy-mode
                        collapsible
                        :width="uiPrefs.leftPanelWidth"
                        @select="handleSelectObject"
                        @request-add="isAddDialogOpen = true"
                        @toggle-hidden="handleToggleHidden"
                        @toggle-locked="handleToggleLocked"
                        @rename="handleRename"
                        @reparent="handleReparentObject"
                        @parent-selection="handleParentSelectionToLast"
                        @unparent-selection="handleUnparentSelection"
                        @reorder="handleReorderObject"
                        @reorder-relative="handleReorderObjectRelative"
                        @bring-front="handleBringToFront"
                        @send-back="handleSendToBack"
                        @delete="handleDeleteObject"
                        @duplicate="handleDuplicateObject"
                        @collapse="uiPrefs.showLeftPanel = false"
                    />
                    <!-- Left Resize Splitter -->
                    <div
                        class="w-1 shrink-0 cursor-col-resize bg-border/50 transition-colors hover:bg-primary/60"
                        title="Drag to resize Object Hierarchy panel"
                        @pointerdown="startPanelResize('left', $event)"
                    />
                </template>
                <button
                    v-else
                    type="button"
                    class="flex w-7 shrink-0 flex-col items-center justify-center border-r border-border bg-surface text-muted transition-colors hover:bg-secondary hover:text-text"
                    title="Expand Object Hierarchy ([)"
                    @click="uiPrefs.showLeftPanel = true"
                >
                    <span class="material-icons text-base">chevron_right</span>
                    <span class="[writing-mode:vertical-rl] rotate-180 text-[10px] font-semibold uppercase tracking-wider mt-2">Objects</span>
                </button>
            </template>

            <!-- Center Panel: Maximized Active Scene Viewport -->
            <CompCanvas
                ref="canvasCompRef"
                :objects="evaluatedObjects"
                :visible-objects="visibleEvaluatedObjects"
                :selected-ids="selectedIds"
                :selected-object="selectedObject"
                :selection-bounds="selectionBounds"
                :selected-anchor-indices="[]"
                :zoom="zoom"
                :offset="offset"
                :tool="activeTool"
                :interaction="activeInteraction"
                :draft="draft"
                :marquee-box="marqueeBox"
                :stage-width="activeScene.width"
                :stage-height="activeScene.height"
                :show-stage="true"
                :hierarchical-transforms="sceneHasHierarchy"
                :scene-background="activeScene.background"
                :assets="sequence.assets"
                :camera="evaluatedCamera"
                :camera-view-enabled="cameraViewEnabled"
                :onion-skins="onionSkinLayers"
                :show-empty-placeholder="activeScene.background.type !== 'image'"
                @pointerdown="handleCanvasPointerDown"
                @pointermove="handleCanvasPointerMove"
                @pointerup="handleCanvasPointerUp"
                @wheel="handleCanvasWheel"
                @context-menu="handleCanvasContextMenu"
                @finish-drawing="finishDraft"
                @zoom-in="zoomByFactor(1.2)"
                @zoom-out="zoomByFactor(1 / 1.2)"
                @reset-zoom="resetZoom"
                @fit-center="fitCenter"
            />

            <!-- Right Panel: Collapsible & Resizable State/Scene Properties -->
            <template v-if="!uiPrefs.isFullCanvas">
                <template v-if="uiPrefs.showRightPanel">
                    <!-- Right Resize Splitter -->
                    <div
                        class="w-1 shrink-0 cursor-col-resize bg-border/50 transition-colors hover:bg-primary/60"
                        title="Drag to resize Properties panel"
                        @pointerdown="startPanelResize('right', $event)"
                    />
                    <CompAnimatorProperties
                        v-model:inspector-tab="inspectorTab"
                        :selected-objects="selectedObjects"
                        :all-objects="evaluatedObjects"
                        :current-frame="currentFrame"
                        :has-keyframe-at-current-frame="hasKeyframeAtCurrentFrame"
                        :active-keyframe="activeKeyframe"
                        :active-clip="activeClip"
                        :assets="sequence.assets"
                        :evaluated-camera="evaluatedCamera"
                        :has-camera-keyframe-at-current-frame="hasCameraKeyframeAtCurrentFrame"
                        :active-camera-keyframe="activeCameraKeyframe"
                        :presets="presets"
                        :width="uiPrefs.rightPanelWidth"
                        collapsible
                        @collapse="uiPrefs.showRightPanel = false"
                        @update-property="updateSelectedObjectProperty"
                        @update-interpolation="updateKeyframeInterpolation"
                        @add-keyframe="addOrUpdateKeyframe()"
                        @delete-keyframe="deleteKeyframe()"
                        @apply-preset="handleOpenApplyPreset"
                        @create-preset="handleCreatePreset"
                        @delete-preset="handleDeletePreset"
                        @rename-clip="handleRenameClip(activeClip.id, $event)"
                        @update-dimensions="handleUpdateDimensions"
                        @update-background="handleUpdateBackground"
                        @upload-background-image="bgImageFileInput?.click()"
                        @clear-background-image="handleClearBackgroundImage"
                        @update-scene-timing="handleUpdateSceneTiming"
                        @extend-range-to-keyframes="handleExtendRangeToKeyframes"
                        @update-camera="handleUpdateCamera"
                        @reset-camera="handleResetCamera"
                        @add-camera-keyframe="addOrUpdateCameraKeyframe"
                        @delete-camera-keyframe="deleteCameraKeyframe()"
                        @update-camera-interpolation="updateCameraKeyframeInterpolation"
                        @upload-audio="audioFileInput?.click()"
                        @update-audio="handleUpdateAudio"
                        @remove-audio="handleRemoveAudio"
                    />
                </template>
                <button
                    v-else
                    type="button"
                    class="flex w-7 shrink-0 flex-col items-center justify-center border-l border-border bg-surface text-muted transition-colors hover:bg-secondary hover:text-text"
                    title="Expand Properties Inspector (])"
                    @click="uiPrefs.showRightPanel = true"
                >
                    <span class="material-icons text-base">chevron_left</span>
                    <span class="[writing-mode:vertical-rl] text-[10px] font-semibold uppercase tracking-wider mt-2">Inspector</span>
                </button>
            </template>
        </div>

        <!-- 5. Bottom: Collapsible & Resizable Active Scene Timeline -->
        <template v-if="!uiPrefs.isFullCanvas">
            <div
                v-if="uiPrefs.showTimeline"
                class="h-1 shrink-0 cursor-row-resize bg-border/50 transition-colors hover:bg-primary/60"
                title="Drag to resize Timeline height"
                @pointerdown="startPanelResize('timeline', $event)"
            />
            <CompAnimatorTimeline
                :objects="evaluatedObjects"
                :animations="animations"
                :selected-ids="selectedIds"
                :selected-keyframe-id="selectedKeyframeId"
                :current-frame="currentFrame"
                :start-frame="settings.startFrame"
                :end-frame="settings.endFrame"
                :total-frames="settings.totalFrames"
                :fps="settings.fps"
                :is-playing="isPlaying"
                :loop="settings.loop"
                :clip-name="activeClip.name"
                :camera-keyframes="cameraKeyframes"
                :selected-camera-keyframe-id="selectedCameraKeyframeId"
                :filter-mode="timelineFilterMode"
                :has-clipboard-pose="poseClipboard.length > 0"
                :height="uiPrefs.timelineHeight"
                :collapsed="!uiPrefs.showTimeline"
                @toggle-collapse="uiPrefs.showTimeline = !uiPrefs.showTimeline"
                @update:current-frame="handleSetCurrentFrame"
                @update:filter-mode="timelineFilterMode = $event"
                @toggle-loop="handleToggleLoop"
                @play="handlePlay"
                @pause="handlePause"
                @stop="handleStop"
                @first-frame="handleFirstFrame"
                @last-frame="handleLastFrame"
                @prev-frame="handlePrevFrame"
                @next-frame="handleNextFrame"
                @prev-keyframe="handlePrevKeyframe"
                @next-keyframe="handleNextKeyframe"
                @select-object="handleSelectObject($event, false)"
                @select-keyframe="(kfId, objId) => {
                    selectedCameraKeyframeId = null
                    selectedKeyframeId = kfId
                    if (objId && !selectedIds.includes(objId)) selectedIds = [objId]
                }"
                @add-keyframe="addOrUpdateKeyframe"
                @delete-keyframe="deleteKeyframe"
                @move-keyframe="moveKeyframe"
                @set-keyframe-interpolation="setKeyframeInterpolationById"
                @move-keyframe-end="isMovingKeyframe = false; isMovingCameraKeyframe = false"
                @select-camera-keyframe="kfId => {
                    selectedKeyframeId = null
                    selectedCameraKeyframeId = kfId
                }"
                @add-camera-keyframe="addOrUpdateCameraKeyframe"
                @delete-camera-keyframe="deleteCameraKeyframe"
                @move-camera-keyframe="moveCameraKeyframe"
                @set-camera-keyframe-interpolation="setCameraKeyframeInterpolationById"
                @copy-pose="handleCopyPose"
                @paste-pose="handlePastePose"
            />
        </template>

        <!-- Modals & Context Menu -->
        <CompContextMenu
            :visible="canvasContextMenu.visible"
            :x="canvasContextMenu.x"
            :y="canvasContextMenu.y"
            :title="canvasContextMenu.objectId ? 'Scene Object' : 'Scene Canvas'"
            :items="canvasContextMenuItems"
            @select="handleCanvasContextMenuSelect"
            @close="canvasContextMenu.visible = false"
        />

        <CompAddObjectDialog
            v-model="isAddDialogOpen"
            :allow-image-import="true"
            :allow-ffobj-import="true"
            @create="handleAddObject"
            @import-svg="svgFileInput?.click()"
            @import-image="imageObjectFileInput?.click()"
            @import-ffobj="ffobjFileInput?.click()"
        />

        <CompApplyPresetModal
            v-model="isApplyPresetModalOpen"
            :preset="activePresetForApply"
            :all-objects="evaluatedObjects"
            :selected-objects="selectedObjects"
            @apply="handleConfirmApplyPreset"
            @insert-new="handleInsertPreset"
        />

        <CompAnimationSettingsModal
            :open="isSettingsModalOpen"
            :settings="settings"
            @close="isSettingsModalOpen = false"
            @save="handleApplySettingsModal"
        />

        <CompAnimationExportModal
            :open="isExportModalOpen"
            :start-frame="settings.startFrame"
            :end-frame="settings.endFrame"
            :fps="settings.fps"
            :scene-width="activeScene.width"
            :scene-height="activeScene.height"
            :clip-count="sequence.clips.length"
            :active-clip-name="activeClip.name"
            :is-exporting="isExporting"
            :export-progress="exportProgress"
            :export-status="exportStatus"
            @close="isExportModalOpen = false"
            @export="handleExecuteExport"
        />

        <CompAnimatorShortcutsModal
            v-model="isShortcutsModalOpen"
        />

        <!-- Hidden File Inputs -->
        <input
            ref="projectFileInput"
            type="file"
            accept=".ffproj,.json"
            class="hidden"
            @change="handleProjectFileSelect"
        />
        <input
            ref="svgFileInput"
            type="file"
            accept=".svg,image/svg+xml"
            class="hidden"
            @change="handleSvgFileSelect"
        />
        <input
            ref="imageObjectFileInput"
            type="file"
            accept="image/*"
            class="hidden"
            @change="handleImageObjectFileSelect"
        />
        <input
            ref="ffobjFileInput"
            type="file"
            accept=".ffobj,.json"
            class="hidden"
            @change="handleFfobjFileSelect"
        />
        <input
            ref="bgImageFileInput"
            type="file"
            accept="image/*"
            class="hidden"
            @change="handleBgImageFileSelect"
        />
        <input
            ref="audioFileInput"
            type="file"
            accept="audio/*"
            class="hidden"
            @change="handleAudioFileSelect"
        />
    </div>
</template>
