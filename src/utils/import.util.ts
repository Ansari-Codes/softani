import type { DesignerObject, DesignerPreset, PathAnchor } from '@/app/designer/types'
import type {
    AnimationClip,
    AnimationScene,
    AnimationSequence,
    AnimationSettings,
    CameraKeyframe,
    ObjectAnimation,
    ProjectAsset,
    ProjectMetadata,
    SceneAudioTrack,
    SceneBackground,
    SceneCameraState
} from '@/app/animator/types'
import { clonePresets } from '@/funcs/preset.fun'
import { remapObjectsWithNewIds } from '@/funcs/object-factory.fun'
import {
    computeSceneDurationFrames,
    createDefaultBackground,
    createDefaultCamera,
    migrateLegacyProjectToSequence
} from '@/funcs/scene.fun'
import type { ArchiveAssetManifestEntry } from './export.util'
import {
    bytesToDataUrl,
    decodeUtf8,
    extractZipArchive,
    guessMimeTypeFromPath,
    isZipBuffer
} from './zip.util'

export interface ParsedProjectResult {
    projectName?: string
    formatVersion?: string
    objects: DesignerObject[]
    presets?: DesignerPreset[]
    animations?: ObjectAnimation[]
    animationSettings?: AnimationSettings
    sequence?: AnimationSequence
    designerObjects?: DesignerObject[]
    metadata?: ProjectMetadata
}

/**
 * Sanitizes an SVG string to remove executable scripts, foreign objects, and dangerous URLs.
 */
export function sanitizeSvgString(raw: string): {
    markup: string
    width: number
    height: number
} {
    const parser = new DOMParser()
    const doc = parser.parseFromString(raw, 'image/svg+xml')

    if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') {
        throw new Error('The selected file is not a valid SVG document.')
    }

    doc.querySelectorAll(
        'script,foreignObject,iframe,object,embed,style,link,animate,animateMotion,animateTransform,set'
    ).forEach(el => el.remove())

    const root = doc.documentElement

    const allElements = [root, ...Array.from(root.querySelectorAll('*'))]
    for (const el of allElements) {
        for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase()
            const value = attr.value.trim().toLowerCase()

            if (name.startsWith('on') || name === 'style') {
                el.removeAttribute(attr.name)
            }
            if ((name === 'href' || name.endsWith(':href')) && !attr.value.startsWith('#')) {
                el.removeAttribute(attr.name)
            }
            if (
                value.includes('javascript:') ||
                value.includes('expression(') ||
                (value.includes('url(') && !value.includes('url(#'))
            ) {
                el.removeAttribute(attr.name)
            }
        }
    }

    const viewBox = root.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
    const width = Number.parseFloat(root.getAttribute('width') ?? '') || viewBox?.[2] || 120
    const height = Number.parseFloat(root.getAttribute('height') ?? '') || viewBox?.[3] || 120

    const serializer = new XMLSerializer()
    const markup = serializer.serializeToString(root)

    return { markup, width, height }
}

/**
 * Parses and sanitizes an uploaded SVG file.
 */
export async function parseSvgFile(file: File): Promise<{
    markup: string
    width: number
    height: number
    name: string
}> {
    const text = await file.text()
    const { markup, width, height } = sanitizeSvgString(text)
    const name = file.name.replace(/\.svg$/i, '') || 'Imported SVG'
    return { markup, width, height, name }
}

const VALID_KINDS = new Set([
    'group', 'rect', 'ellipse', 'polygon', 'star',
    'line', 'curve', 'pen', 'text', 'svg', 'image'
])

export function validateObjectsArray(
    objectsArray: unknown[],
    assets?: Record<string, ProjectAsset>
): DesignerObject[] {
    const validated: DesignerObject[] = []
    for (const item of objectsArray) {
        if (!item || typeof item !== 'object') continue
        const obj = item as Record<string, unknown>

        if (
            typeof obj.id === 'string' &&
            typeof obj.name === 'string' &&
            VALID_KINDS.has(String(obj.kind))
        ) {
            let anchors: PathAnchor[] | undefined
            if (Array.isArray(obj.anchors)) {
                anchors = (obj.anchors as Record<string, unknown>[]).map((a, aIdx) => ({
                    id: typeof a.id === 'string' ? a.id : `a_${obj.id}_${aIdx}`,
                    x: Number(a.x) || 0,
                    y: Number(a.y) || 0,
                    type: (a.type as PathAnchor['type']) || 'corner',
                    handleIn: a.handleIn && typeof a.handleIn === 'object'
                        ? { x: Number((a.handleIn as Record<string, unknown>).x) || 0, y: Number((a.handleIn as Record<string, unknown>).y) || 0 }
                        : null,
                    handleOut: a.handleOut && typeof a.handleOut === 'object'
                        ? { x: Number((a.handleOut as Record<string, unknown>).x) || 0, y: Number((a.handleOut as Record<string, unknown>).y) || 0 }
                        : null
                }))
            }

            const imageAssetId = typeof obj.imageAssetId === 'string' ? obj.imageAssetId : undefined
            const resolvedImageData = typeof obj.imageData === 'string'
                ? obj.imageData
                : (imageAssetId ? assets?.[imageAssetId]?.dataUrl : undefined)

            validated.push({
                id: String(obj.id),
                name: String(obj.name),
                kind: obj.kind as DesignerObject['kind'],
                x: Number(obj.x) || 0,
                y: Number(obj.y) || 0,
                width: Math.max(1, Number(obj.width) || 100),
                height: Math.max(1, Number(obj.height) || 100),
                rotation: Number(obj.rotation) || 0,
                scaleX: Number(obj.scaleX) || 1,
                scaleY: Number(obj.scaleY) || 1,
                opacity: typeof obj.opacity === 'number' ? obj.opacity : 1,
                fillMode: (obj.fillMode as DesignerObject['fillMode']) || 'solid',
                fill: typeof obj.fill === 'string' ? obj.fill : '#59AFFF',
                gradientAngle: typeof obj.gradientAngle === 'number' ? obj.gradientAngle : undefined,
                gradientStops: Array.isArray(obj.gradientStops) ? (obj.gradientStops as DesignerObject['gradientStops']) : undefined,
                strokeMode: (obj.strokeMode as DesignerObject['strokeMode']) || 'solid',
                stroke: typeof obj.stroke === 'string' ? obj.stroke : '#2377C8',
                strokeWidth: typeof obj.strokeWidth === 'number' ? obj.strokeWidth : 2,
                strokeOpacity: typeof obj.strokeOpacity === 'number' ? obj.strokeOpacity : undefined,
                strokeDash: typeof obj.strokeDash === 'string' ? obj.strokeDash : undefined,
                strokeLinecap: obj.strokeLinecap as DesignerObject['strokeLinecap'],
                strokeLinejoin: obj.strokeLinejoin as DesignerObject['strokeLinejoin'],
                radius: Number(obj.radius) || 0,
                hidden: Boolean(obj.hidden),
                locked: Boolean(obj.locked),
                parentId: obj.parentId === null ? null : (typeof obj.parentId === 'string' ? obj.parentId : undefined),
                groupId: typeof obj.groupId === 'string' ? obj.groupId : null,
                relativeTo: typeof obj.relativeTo === 'string' ? obj.relativeTo : null,
                pivotX: typeof obj.pivotX === 'number' ? obj.pivotX : 0.5,
                pivotY: typeof obj.pivotY === 'number' ? obj.pivotY : 0.5,
                closed: typeof obj.closed === 'boolean' ? obj.closed : undefined,
                points: Array.isArray(obj.points)
                    ? obj.points.map((p: Record<string, unknown>) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
                    : [],
                anchors,
                text: typeof obj.text === 'string' ? obj.text : undefined,
                fontSize: typeof obj.fontSize === 'number' ? obj.fontSize : undefined,
                fontFamily: typeof obj.fontFamily === 'string' ? obj.fontFamily : undefined,
                fontWeight: typeof obj.fontWeight === 'string' ? obj.fontWeight : undefined,
                textAlign: obj.textAlign as DesignerObject['textAlign'],
                svgData: typeof obj.svgData === 'string' ? obj.svgData : undefined,
                imageAssetId,
                imageData: resolvedImageData
            })
        }
    }
    return validated
}

function hydrateSceneFromRaw(
    rawScene: Record<string, unknown>,
    assets: Record<string, ProjectAsset>
): AnimationScene {
    const rawBg = (rawScene.background && typeof rawScene.background === 'object')
        ? (rawScene.background as Record<string, unknown>)
        : {}

    const bgAssetId = typeof rawBg.imageAssetId === 'string' ? rawBg.imageAssetId : undefined
    const resolvedBgUrl = typeof rawBg.imageDataUrl === 'string'
        ? rawBg.imageDataUrl
        : (bgAssetId ? assets[bgAssetId]?.dataUrl : undefined)

    const background: SceneBackground = {
        ...createDefaultBackground(),
        type: (rawBg.type === 'color' || rawBg.type === 'image' || rawBg.type === 'transparent')
            ? rawBg.type
            : 'color',
        color: typeof rawBg.color === 'string' ? rawBg.color : '#FFFFFF',
        imageAssetId: bgAssetId,
        imageDataUrl: resolvedBgUrl,
        opacity: typeof rawBg.opacity === 'number' ? rawBg.opacity : 1,
        fit: (rawBg.fit === 'cover' || rawBg.fit === 'contain' || rawBg.fit === 'stretch' || rawBg.fit === 'native')
            ? rawBg.fit
            : 'cover',
        fixedToViewport: Boolean(rawBg.fixedToViewport)
    }

    const rawAnim = (rawScene.animation && typeof rawScene.animation === 'object')
        ? (rawScene.animation as Record<string, unknown>)
        : {}

    const startFrame = typeof rawAnim.startFrame === 'number' ? rawAnim.startFrame : 0
    const endFrame = typeof rawAnim.endFrame === 'number' ? Math.max(startFrame, rawAnim.endFrame) : 60
    const totalFrames = typeof rawAnim.totalFrames === 'number' ? Math.max(endFrame, rawAnim.totalFrames) : endFrame

    const rawCam = (rawScene.camera && typeof rawScene.camera === 'object')
        ? (rawScene.camera as Record<string, unknown>)
        : {}

    const camera: SceneCameraState = {
        ...createDefaultCamera(),
        x: typeof rawCam.x === 'number' ? rawCam.x : 0,
        y: typeof rawCam.y === 'number' ? rawCam.y : 0,
        zoom: typeof rawCam.zoom === 'number' ? Math.max(0.05, rawCam.zoom) : 1,
        rotation: typeof rawCam.rotation === 'number' ? rawCam.rotation : 0
    }

    const objects = Array.isArray(rawScene.objects)
        ? validateObjectsArray(rawScene.objects, assets)
        : []

    const tracks = Array.isArray(rawAnim.tracks)
        ? (rawAnim.tracks as ObjectAnimation[])
        : []

    const cameraKeyframes = Array.isArray(rawAnim.cameraKeyframes)
        ? (rawAnim.cameraKeyframes as CameraKeyframe[])
        : []

    let audio: SceneAudioTrack | null = null
    if (rawScene.audio && typeof rawScene.audio === 'object') {
        const rawAudio = rawScene.audio as Record<string, unknown>
        if (typeof rawAudio.assetId === 'string') {
            audio = {
                id: typeof rawAudio.id === 'string' ? rawAudio.id : `audio_${Date.now()}`,
                assetId: rawAudio.assetId,
                name: typeof rawAudio.name === 'string' ? rawAudio.name : 'Audio Track',
                volume: typeof rawAudio.volume === 'number' ? rawAudio.volume : 1,
                muted: Boolean(rawAudio.muted),
                startOffsetSec: typeof rawAudio.startOffsetSec === 'number' ? rawAudio.startOffsetSec : 0,
                durationSec: typeof rawAudio.durationSec === 'number' ? rawAudio.durationSec : undefined
            }
        }
    }

    return {
        id: typeof rawScene.id === 'string' ? rawScene.id : `scene_${Date.now()}`,
        width: Math.max(100, Number(rawScene.width) || 800),
        height: Math.max(100, Number(rawScene.height) || 600),
        background,
        objects,
        animation: {
            startFrame,
            endFrame,
            totalFrames,
            loop: typeof rawAnim.loop === 'boolean' ? rawAnim.loop : true,
            tracks,
            cameraKeyframes
        },
        camera,
        audio
    }
}

/**
 * Parses a ZIP-based .ffproj archive into an AnimationSequence + metadata.
 */
export async function parseProjectArchive(buffer: ArrayBuffer | Uint8Array): Promise<ParsedProjectResult> {
    const zipEntries = await extractZipArchive(buffer)
    const projectBytes = zipEntries.get('project.json')
    if (!projectBytes) {
        throw new Error('Invalid project archive: project.json is missing.')
    }

    const projectData = JSON.parse(decodeUtf8(projectBytes)) as Record<string, unknown>

    let metadata: ProjectMetadata | undefined
    const metaBytes = zipEntries.get('metadata.json')
    if (metaBytes) {
        try {
            metadata = JSON.parse(decodeUtf8(metaBytes)) as ProjectMetadata
        } catch {
            // Optional metadata parse fallback
        }
    }

    const assets: Record<string, ProjectAsset> = {}
    if (Array.isArray(projectData.assets)) {
        for (const item of projectData.assets as ArchiveAssetManifestEntry[]) {
            if (!item || typeof item.id !== 'string' || typeof item.path !== 'string') continue
            const bytes = zipEntries.get(item.path)
            if (!bytes) continue
            const mime = item.mimeType || guessMimeTypeFromPath(item.path)
            assets[item.id] = {
                id: item.id,
                kind: item.kind === 'audio' ? 'audio' : 'image',
                name: item.name || item.id,
                mimeType: mime,
                dataUrl: bytesToDataUrl(bytes, mime),
                width: item.width,
                height: item.height,
                durationSec: item.durationSec
            }
        }
    }

    const rawClips = Array.isArray(projectData.clips) ? (projectData.clips as Record<string, unknown>[]) : []
    rawClips.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))

    const clips: AnimationClip[] = []
    for (const entry of rawClips) {
        const sceneFile = typeof entry.sceneFile === 'string' ? entry.sceneFile : ''
        const sceneBytes = sceneFile ? zipEntries.get(sceneFile) : undefined
        let scene: AnimationScene

        if (sceneBytes) {
            const rawScene = JSON.parse(decodeUtf8(sceneBytes)) as Record<string, unknown>
            scene = hydrateSceneFromRaw(rawScene, assets)
        } else if (entry.scene && typeof entry.scene === 'object') {
            scene = hydrateSceneFromRaw(entry.scene as Record<string, unknown>, assets)
        } else {
            continue
        }

        const fps = Math.max(1, Number(entry.fps) || 24)
        clips.push({
            id: typeof entry.id === 'string' ? entry.id : `clip_${clips.length + 1}`,
            name: typeof entry.name === 'string' ? entry.name : `Scene ${clips.length + 1}`,
            scene,
            durationFrames: computeSceneDurationFrames(scene),
            fps,
            notes: typeof entry.notes === 'string' ? entry.notes : undefined
        })
    }

    if (clips.length === 0) {
        throw new Error('Project archive contains no valid scenes.')
    }

    const requestedActiveId = typeof projectData.activeClipId === 'string' ? projectData.activeClipId : null
    const activeClip = clips.find(c => c.id === requestedActiveId) ?? clips[0]

    const sequence: AnimationSequence = {
        clips,
        activeClipId: activeClip.id,
        assets
    }

    const designerObjects = Array.isArray(projectData.designerObjects)
        ? validateObjectsArray(projectData.designerObjects, assets)
        : undefined

    const presets = Array.isArray(projectData.presets)
        ? clonePresets(
            (projectData.presets as DesignerPreset[]).filter(
                p => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.elements)
            )
        )
        : undefined

    return {
        projectName: typeof projectData.projectName === 'string' ? projectData.projectName : metadata?.projectName,
        formatVersion: typeof projectData.formatVersion === 'string' ? projectData.formatVersion : '3.0',
        objects: activeClip.scene.objects,
        animations: activeClip.scene.animation.tracks,
        animationSettings: {
            fps: activeClip.fps,
            startFrame: activeClip.scene.animation.startFrame,
            endFrame: activeClip.scene.animation.endFrame,
            totalFrames: activeClip.scene.animation.totalFrames,
            loop: activeClip.scene.animation.loop
        },
        sequence,
        designerObjects,
        presets,
        metadata
    }
}

/**
 * Reads and validates a project file (.ffproj ZIP archive or legacy JSON / .ffobj).
 * Automatically migrates legacy single-scene v1/v2 files into a 1-clip AnimationSequence.
 */
export async function parseProjectJson(file: File): Promise<ParsedProjectResult> {
    if (typeof file.arrayBuffer === 'function') {
        const buffer = await file.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        if (isZipBuffer(bytes)) {
            return parseProjectArchive(bytes)
        }
    }

    const text = await file.text()
    const data: unknown = JSON.parse(text)

    if (!data || typeof data !== 'object') {
        throw new Error('Invalid project file format.')
    }

    const raw = data as Record<string, unknown>

    if (raw.sequence && typeof raw.sequence === 'object') {
        const seqRaw = raw.sequence as Record<string, unknown>
        const assets = (seqRaw.assets && typeof seqRaw.assets === 'object')
            ? (seqRaw.assets as Record<string, ProjectAsset>)
            : {}
        const clipsRaw = Array.isArray(seqRaw.clips) ? (seqRaw.clips as Record<string, unknown>[]) : []
        const clips: AnimationClip[] = clipsRaw.map((c, idx) => {
            const scene = hydrateSceneFromRaw((c.scene as Record<string, unknown>) || {}, assets)
            return {
                id: typeof c.id === 'string' ? c.id : `clip_${idx + 1}`,
                name: typeof c.name === 'string' ? c.name : `Scene ${idx + 1}`,
                scene,
                durationFrames: computeSceneDurationFrames(scene),
                fps: Math.max(1, Number(c.fps) || 24),
                notes: typeof c.notes === 'string' ? c.notes : undefined
            }
        })
        if (clips.length === 0) {
            throw new Error('Project file does not contain valid scenes.')
        }
        const activeClip = clips.find(c => c.id === seqRaw.activeClipId) ?? clips[0]
        const presets = Array.isArray(raw.presets)
            ? clonePresets(
                (raw.presets as DesignerPreset[]).filter(
                    p => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.elements)
                )
            )
            : undefined
        return {
            projectName: typeof raw.projectName === 'string' ? raw.projectName : undefined,
            formatVersion: typeof raw.formatVersion === 'string' ? raw.formatVersion : '3.0',
            objects: activeClip.scene.objects,
            presets,
            animations: activeClip.scene.animation.tracks,
            animationSettings: {
                fps: activeClip.fps,
                startFrame: activeClip.scene.animation.startFrame,
                endFrame: activeClip.scene.animation.endFrame,
                totalFrames: activeClip.scene.animation.totalFrames,
                loop: activeClip.scene.animation.loop
            },
            sequence: {
                clips,
                activeClipId: activeClip.id,
                assets
            }
        }
    }

    let objectsArray: unknown[] = []
    if (Array.isArray(raw.objects)) {
        objectsArray = raw.objects
    } else if (Array.isArray(raw)) {
        objectsArray = raw
    } else {
        throw new Error('Project file does not contain valid objects.')
    }

    const validated = validateObjectsArray(objectsArray)

    if (validated.length === 0) {
        throw new Error('No valid objects found in this file.')
    }

    let animations: ObjectAnimation[] | undefined
    if (Array.isArray(raw.animations)) {
        animations = raw.animations as ObjectAnimation[]
    }

    let animationSettings: AnimationSettings | undefined
    if (raw.animationSettings && typeof raw.animationSettings === 'object') {
        animationSettings = raw.animationSettings as AnimationSettings
    }

    const migratedSequence = migrateLegacyProjectToSequence({
        objects: validated,
        animations,
        animationSettings,
        width: typeof raw.width === 'number' ? raw.width : undefined,
        height: typeof raw.height === 'number' ? raw.height : undefined,
        background: raw.background && typeof raw.background === 'object'
            ? (raw.background as Partial<SceneBackground>)
            : undefined,
        camera: raw.camera && typeof raw.camera === 'object'
            ? (raw.camera as Partial<SceneCameraState>)
            : undefined
    })

    let presets: DesignerPreset[] | undefined
    if (Array.isArray(raw.presets)) {
        presets = clonePresets(
            (raw.presets as DesignerPreset[]).filter(
                p => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.elements)
            )
        )
    }

    return {
        projectName: typeof raw.projectName === 'string' ? raw.projectName : undefined,
        formatVersion: typeof raw.formatVersion === 'string' ? raw.formatVersion : '2.0',
        objects: validated,
        presets,
        animations,
        animationSettings,
        sequence: migratedSequence
    }
}

export const parseProjectFile = parseProjectJson

/**
 * Parses a reusable .ffobj (or single-scene .json) file and remaps its object IDs for safe insertion.
 */
export async function parseObjectImportFile(file: File): Promise<{
    name: string
    objects: DesignerObject[]
}> {
    const parsed = await parseProjectJson(file)
    const { objects } = remapObjectsWithNewIds(parsed.objects)
    const name = file.name.replace(/\.(ffobj|ffproj|json)$/i, '') || 'Imported Object'
    return { name, objects }
}

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result)
            } else {
                reject(new Error('Failed to read file as Data URL.'))
            }
        }
        reader.onerror = () => reject(reader.error || new Error('File read error.'))
        reader.readAsDataURL(file)
    })
}

/**
 * Reads an image file into a persistent Data URL-backed ProjectAsset with dimensions.
 */
export async function readImageFileAsAsset(file: File): Promise<ProjectAsset> {
    const dataUrl = await readFileAsDataUrl(file)
    const dimensions = await new Promise<{ width: number; height: number }>(resolve => {
        const img = new Image()
        img.onload = () => resolve({
            width: img.naturalWidth || 400,
            height: img.naturalHeight || 300
        })
        img.onerror = () => resolve({ width: 400, height: 300 })
        img.src = dataUrl
    })

    return {
        id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'image',
        name: file.name || 'image',
        mimeType: file.type || 'image/png',
        dataUrl,
        width: dimensions.width,
        height: dimensions.height
    }
}

/**
 * Reads an audio file into a persistent Data URL-backed ProjectAsset with duration metadata.
 */
export async function readAudioFileAsAsset(file: File): Promise<ProjectAsset> {
    const dataUrl = await readFileAsDataUrl(file)
    const durationSec = await new Promise<number | undefined>(resolve => {
        const audio = document.createElement('audio')
        audio.preload = 'metadata'
        audio.onloadedmetadata = () => {
            const dur = Number.isFinite(audio.duration) ? audio.duration : undefined
            resolve(dur)
        }
        audio.onerror = () => resolve(undefined)
        audio.src = dataUrl
    })

    return {
        id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'audio',
        name: file.name || 'audio',
        mimeType: file.type || 'audio/mpeg',
        dataUrl,
        durationSec
    }
}
