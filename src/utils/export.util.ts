import type { DesignerObject, DesignerPreset } from '@/app/designer/types'
import type {
    AnimationScene,
    AnimationSequence,
    AnimationSettings,
    ObjectAnimation,
    ProjectAsset,
    ProjectMetadata,
    SceneCameraState
} from '@/app/animator/types'
import { clonePresets } from '@/funcs/preset.fun'
import { computeMultiBounds } from '@/funcs/geometry.fun'
import { getDirectChildren, getObjectParentId } from '@/funcs/hierarchy.fun'
import {
    backgroundFitToPreserveAspectRatio,
    cameraContentSvgTransform,
    escapeXml,
    getLinearGradientCoordinates,
    isCameraIdentity,
    paintValue,
    renderObjectPathD,
    svgTransform
} from '@/funcs/rendering.fun'
import { cloneDesignerObjects, generateUniqueId } from '@/funcs/object-factory.fun'
import { cloneClip } from '@/funcs/scene.fun'
import {
    createZipArchive,
    dataUrlToBytes,
    extensionFromMimeType,
    type ZipEntryInput
} from './zip.util'

/**
 * Downloads a Blob to the user's computer.
 */
export function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 100)
}

function buildSvgGradients(visibleObjects: DesignerObject[]): string {
    return visibleObjects
        .flatMap(object => {
            const list: string[] = []
            if (object.fillMode === 'gradient') {
                const coords = getLinearGradientCoordinates(object.gradientAngle || 45)
                const stops = object.gradientStops && object.gradientStops.length > 0
                    ? object.gradientStops.map(s =>
                        `    <stop offset="${Math.round(s.offset * 100)}%" stop-color="${escapeXml(s.color)}" stop-opacity="${s.opacity !== undefined ? s.opacity : 1}" />`
                    ).join('\n')
                    : `    <stop offset="0%" stop-color="${escapeXml(object.fill)}" />\n    <stop offset="100%" stop-color="#C084FC" />`

                list.push(
                    `  <linearGradient id="${escapeXml(object.id)}-fill-gradient" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}">\n${stops}\n  </linearGradient>`
                )
            }
            if (object.strokeMode === 'gradient') {
                const coords = getLinearGradientCoordinates(object.gradientAngle || 45)
                list.push(
                    `  <linearGradient id="${escapeXml(object.id)}-stroke-gradient" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}">\n` +
                    `    <stop offset="0%" stop-color="${escapeXml(object.stroke)}" />\n` +
                    `    <stop offset="100%" stop-color="#C084FC" />\n` +
                    `  </linearGradient>`
                )
            }
            return list
        })
        .join('\n')
}

function buildSingleSvgShapeMarkup(
    object: DesignerObject,
    assets?: Record<string, ProjectAsset>,
    withTransform = true
): string {
    const transformAttr = withTransform ? `transform="${svgTransform(object)}" ` : ''
    const fillAttr = paintValue(object, 'fill')
    const strokeAttr = paintValue(object, 'stroke')
    const dashAttr = object.strokeDash ? `stroke-dasharray="${object.strokeDash}" ` : ''
    const capAttr = object.strokeLinecap ? `stroke-linecap="${object.strokeLinecap}" ` : ''
    const joinAttr = object.strokeLinejoin ? `stroke-linejoin="${object.strokeLinejoin}" ` : ''
    const strokeOpAttr = object.strokeOpacity !== undefined ? `stroke-opacity="${object.strokeOpacity}" ` : ''

    const common = `${transformAttr}opacity="${object.opacity}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${object.strokeWidth}" ${strokeOpAttr}${dashAttr}${capAttr}${joinAttr}`.trim()

    if (object.kind === 'rect') {
        return `<rect width="${object.width}" height="${object.height}" rx="${object.radius}" ${common} />`
    }
    if (object.kind === 'ellipse') {
        return `<ellipse cx="${object.width / 2}" cy="${object.height / 2}" rx="${object.width / 2}" ry="${object.height / 2}" ${common} />`
    }
    if (['polygon', 'star', 'line', 'curve', 'pen'].includes(object.kind)) {
        const d = renderObjectPathD(object)
        return `<path d="${d}" ${common} />`
    }
    if (object.kind === 'text') {
        const fontSize = object.fontSize || 18
        const fontWeight = object.fontWeight || 'normal'
        const fontFamilyAttr = object.fontFamily ? `font-family="${escapeXml(object.fontFamily)}" ` : ''
        const textAnchor = object.textAlign === 'center' ? 'middle' : object.textAlign === 'right' ? 'end' : 'start'
        const textX = object.textAlign === 'center' ? object.width / 2 : object.textAlign === 'right' ? object.width : 0
        return `<text x="${textX}" y="${fontSize}" font-size="${fontSize}" ${fontFamilyAttr}font-weight="${fontWeight}" text-anchor="${textAnchor}" ${common}>${escapeXml(object.text || '')}</text>`
    }
    if (object.kind === 'svg' && object.svgData) {
        return `<g ${transformAttr}opacity="${object.opacity}"><image width="${object.width}" height="${object.height}" preserveAspectRatio="none" href="data:image/svg+xml;charset=utf-8,${encodeURIComponent(object.svgData)}" /></g>`
    }
    if (object.kind === 'image') {
        const href = object.imageData || (object.imageAssetId ? assets?.[object.imageAssetId]?.dataUrl : undefined)
        if (href) {
            return `<g ${transformAttr}opacity="${object.opacity}"><image width="${object.width}" height="${object.height}" preserveAspectRatio="none" href="${escapeXml(href)}" /></g>`
        }
    }
    return ''
}

function buildSvgShapes(
    visibleObjects: DesignerObject[],
    assets?: Record<string, ProjectAsset>
): string {
    return visibleObjects
        .map(object => {
            const markup = buildSingleSvgShapeMarkup(object, assets, true)
            return markup ? `  ${markup}` : ''
        })
        .filter(Boolean)
        .join('\n')
}

function buildHierarchicalSvgTree(
    allObjects: DesignerObject[],
    subsetIds?: Set<string>,
    assets?: Record<string, ProjectAsset>
): string {
    const idSet = new Set(allObjects.map(o => o.id))
    const visited = new Set<string>()

    function renderNode(obj: DesignerObject, indent: number): string {
        if (visited.has(obj.id) || obj.hidden) return ''
        if (subsetIds && !subsetIds.has(obj.id)) {
            // Still traverse descendants if subset matches child without parent
            const children = getDirectChildren(obj.id, allObjects)
            return children.map(c => renderNode(c, indent)).filter(Boolean).join('\n')
        }
        visited.add(obj.id)

        const pad = ' '.repeat(indent)
        const children = getDirectChildren(obj.id, allObjects)
        const hasChildren = children.length > 0
        const transform = svgTransform(obj)

        if (!hasChildren) {
            if (obj.kind === 'group') return ''
            const leaf = buildSingleSvgShapeMarkup(obj, assets, false)
            if (!leaf) return ''
            return `${pad}<g id="${escapeXml(obj.id)}" data-name="${escapeXml(obj.name)}" transform="${transform}" opacity="${obj.opacity}">\n${pad}  ${leaf.replace(`opacity="${obj.opacity}"`, '').trim()}\n${pad}</g>`
        }

        const selfShape = obj.kind === 'group' ? '' : buildSingleSvgShapeMarkup(obj, assets, false)
        const childMarkup = children.map(c => renderNode(c, indent + 2)).filter(Boolean).join('\n')
        const selfLine = selfShape ? `\n${pad}  ${selfShape.replace(`opacity="${obj.opacity}"`, '').trim()}` : ''
        const childBlock = childMarkup ? `\n${childMarkup}` : ''
        return `${pad}<g id="${escapeXml(obj.id)}" data-name="${escapeXml(obj.name)}" transform="${transform}" opacity="${obj.opacity}">${selfLine}${childBlock}\n${pad}</g>`
    }

    const roots = allObjects.filter(o => {
        const pId = getObjectParentId(o)
        return !pId || !idSet.has(pId)
    })

    return roots.map(r => renderNode(r, 2)).filter(Boolean).join('\n')
}

function isObjectOrAncestorHidden(object: DesignerObject, all: DesignerObject[]): boolean {
    if (object.hidden) return true
    let parentId = getObjectParentId(object)
    const visited = new Set<string>([object.id])
    while (parentId && !visited.has(parentId)) {
        visited.add(parentId)
        const parent = all.find(o => o.id === parentId)
        if (!parent) break
        if (parent.hidden) return true
        parentId = getObjectParentId(parent)
    }
    return false
}

/**
 * Serializes visible DesignerObjects into an SVG string document (for Designer export).
 * Preserves parent-child nesting when objects use `parentId` hierarchy.
 */
export function generateSvgDocument(objects: DesignerObject[], allContextObjects?: DesignerObject[]): string {
    const context = allContextObjects && allContextObjects.length > 0 ? allContextObjects : objects
    const isHierarchical = context.some(o => o.parentId !== undefined)

    const visibleObjects = objects.filter(obj => obj.kind !== 'group' && !isObjectOrAncestorHidden(obj, context))
    const bounds = computeMultiBounds(visibleObjects, context) ?? {
        x: 0,
        y: 0,
        width: 800,
        height: 600
    }

    const margin = 20
    const viewBoxX = Math.round(bounds.x - margin)
    const viewBoxY = Math.round(bounds.y - margin)
    const viewBoxWidth = Math.round(bounds.width + margin * 2)
    const viewBoxHeight = Math.round(bounds.height + margin * 2)

    const gradients = buildSvgGradients(visibleObjects)
    const shapes = isHierarchical
        ? buildHierarchicalSvgTree(
            context,
            allContextObjects ? new Set(objects.map(o => o.id)) : undefined
        )
        : buildSvgShapes(visibleObjects)

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${viewBoxWidth}"
     height="${viewBoxHeight}"
     viewBox="${viewBoxX} ${viewBoxY} ${viewBoxWidth} ${viewBoxHeight}">
  <defs>
${gradients}
  </defs>
${shapes}
</svg>`
}

/**
 * Serializes an evaluated AnimationScene at its exact stage dimensions, background,
 * and camera transform into an SVG string for preview thumbnails or frame rendering.
 */
export function generateSceneSvgDocument(
    scene: AnimationScene,
    evaluatedObjects: DesignerObject[],
    options?: {
        assets?: Record<string, ProjectAsset>
        camera?: SceneCameraState
        applyCamera?: boolean
        outputWidth?: number
        outputHeight?: number
    }
): string {
    const isHierarchical = evaluatedObjects.some(o => o.parentId !== undefined)
    const visibleObjects = evaluatedObjects.filter(
        obj => obj.kind !== 'group' && !isObjectOrAncestorHidden(obj, evaluatedObjects)
    )
    const width = options?.outputWidth ?? scene.width
    const height = options?.outputHeight ?? scene.height
    const applyCamera = options?.applyCamera ?? true
    const camera = options?.camera ?? scene.camera

    const gradients = buildSvgGradients(visibleObjects)
    const shapes = isHierarchical
        ? buildHierarchicalSvgTree(evaluatedObjects, undefined, options?.assets)
        : buildSvgShapes(visibleObjects, options?.assets)

    let baseBackdropMarkup = ''
    let fixedBgImageMarkup = ''
    let worldBgImageMarkup = ''

    if (scene.background.type === 'color') {
        const opacity = scene.background.opacity ?? 1
        baseBackdropMarkup = `  <rect x="0" y="0" width="${scene.width}" height="${scene.height}" fill="${escapeXml(scene.background.color || '#FFFFFF')}" fill-opacity="${opacity}" />`
    } else if (scene.background.type === 'image') {
        baseBackdropMarkup = `  <rect x="0" y="0" width="${scene.width}" height="${scene.height}" fill="${escapeXml(scene.background.color || '#FFFFFF')}" />`
        const bgUrl = scene.background.imageDataUrl
            || (scene.background.imageAssetId ? options?.assets?.[scene.background.imageAssetId]?.dataUrl : undefined)
        const bgOpacity = scene.background.opacity ?? 1
        if (bgUrl) {
            const bgAsset = scene.background.imageAssetId ? options?.assets?.[scene.background.imageAssetId] : undefined
            const imgMarkup = scene.background.fit === 'native' && bgAsset?.width && bgAsset?.height
                ? `  <image x="0" y="0" width="${bgAsset.width}" height="${bgAsset.height}" opacity="${bgOpacity}" href="${escapeXml(bgUrl)}" />`
                : `  <image x="0" y="0" width="${scene.width}" height="${scene.height}" opacity="${bgOpacity}" preserveAspectRatio="${backgroundFitToPreserveAspectRatio(scene.background.fit)}" href="${escapeXml(bgUrl)}" />`

            if (scene.background.fixedToViewport) {
                fixedBgImageMarkup = imgMarkup
            } else {
                worldBgImageMarkup = imgMarkup
            }
        }
    }

    const camTransform = applyCamera && !isCameraIdentity(camera)
        ? cameraContentSvgTransform(camera, scene.width, scene.height)
        : ''

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="${width}"
     height="${height}"
     viewBox="0 0 ${scene.width} ${scene.height}">
  <defs>
    <clipPath id="scene-stage-clip">
      <rect x="0" y="0" width="${scene.width}" height="${scene.height}" />
    </clipPath>
${gradients}
  </defs>
  <g clip-path="url(#scene-stage-clip)">
${baseBackdropMarkup}${fixedBgImageMarkup ? `\n${fixedBgImageMarkup}` : ''}
    <g${camTransform ? ` transform="${camTransform}"` : ''}>
${worldBgImageMarkup ? `${worldBgImageMarkup}\n` : ''}${shapes}
    </g>
  </g>
</svg>`
}

/**
 * Exports current objects as an SVG file.
 */
export function exportSvgFile(
    objects: DesignerObject[],
    filename = 'design.svg',
    allContextObjects?: DesignerObject[]
): void {
    const svg = generateSvgDocument(objects, allContextObjects)
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    downloadBlob(blob, filename.endsWith('.svg') ? filename : `${filename}.svg`)
}

/**
 * Exports objects as a PNG image using an offscreen canvas.
 */
export async function exportPngFile(
    objects: DesignerObject[],
    filename = 'design.png',
    scale = 2,
    allContextObjects?: DesignerObject[]
): Promise<void> {
    const svgString = generateSvgDocument(objects, allContextObjects)
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)

    const img = new Image()

    await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = e => reject(e)
        img.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = (img.naturalWidth || 800) * scale
    canvas.height = (img.naturalHeight || 600) * scale

    const ctx = canvas.getContext('2d')
    if (!ctx) {
        URL.revokeObjectURL(url)
        throw new Error('Canvas 2D context is unavailable.')
    }

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(url)

    const pngBlob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'))
    if (!pngBlob) throw new Error('Failed to generate PNG blob.')

    downloadBlob(pngBlob, filename.endsWith('.png') ? filename : `${filename}.png`)
}

/**
 * Exports Designer objects and presets (or legacy objects + animation data) in SoftAni JSON .ffproj format.
 */
export function exportProjectJson(
    objects: DesignerObject[],
    projectName = 'FrameForge Project',
    filename = 'project.ffproj',
    animations?: ObjectAnimation[],
    animationSettings?: AnimationSettings,
    presets?: DesignerPreset[]
): void {
    const payload = {
        app: 'SoftAni',
        workspace: presets !== undefined ? 'designer' : 'legacy',
        formatVersion: presets !== undefined ? '3.1' : '2.0',
        projectName,
        createdAt: new Date().toISOString(),
        objects,
        presets: presets || undefined,
        animations: animations || [],
        animationSettings: animationSettings || undefined
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json'
    })
    downloadBlob(blob, filename.endsWith('.ffproj') || filename.endsWith('.json') ? filename : `${filename}.ffproj`)
}

export interface ArchiveAssetManifestEntry {
    id: string
    kind: 'image' | 'audio'
    name: string
    mimeType: string
    path: string
    width?: number
    height?: number
    durationSec?: number
}

/**
 * Packages the complete multi-scene SoftAni project (sequence, clips, scenes, assets,
 * and optional Designer workspace objects) into a standard ZIP archive (.ffproj).
 */
export function buildProjectArchiveBytes(
    sequence: AnimationSequence,
    projectName = 'SoftAni Studio Project',
    designerObjects?: DesignerObject[],
    presets?: DesignerPreset[]
): Uint8Array {
    const nowIso = new Date().toISOString()
    const entries: ZipEntryInput[] = []
    const assetsToPack: Record<string, ProjectAsset> = {}

    for (const [id, asset] of Object.entries(sequence.assets)) {
        assetsToPack[id] = { ...asset }
    }

    const normalizedClips = sequence.clips.map(rawClip => {
        const clip = cloneClip(rawClip)

        if (clip.scene.background.type === 'image') {
            let assetId = clip.scene.background.imageAssetId
            const rawDataUrl = clip.scene.background.imageDataUrl
            if (rawDataUrl && (!assetId || !assetsToPack[assetId])) {
                assetId = assetId || generateUniqueId('asset_img')
                const parsed = dataUrlToBytes(rawDataUrl)
                assetsToPack[assetId] = {
                    id: assetId,
                    kind: 'image',
                    name: `${clip.name}-background`,
                    mimeType: parsed?.mimeType || 'image/png',
                    dataUrl: rawDataUrl
                }
            }
            if (assetId && assetsToPack[assetId]) {
                clip.scene.background.imageAssetId = assetId
                delete clip.scene.background.imageDataUrl
            }
        }

        clip.scene.objects = clip.scene.objects.map(obj => {
            if (obj.kind !== 'image') return obj
            let assetId = obj.imageAssetId
            if (obj.imageData && (!assetId || !assetsToPack[assetId])) {
                assetId = assetId || generateUniqueId('asset_img')
                const parsed = dataUrlToBytes(obj.imageData)
                assetsToPack[assetId] = {
                    id: assetId,
                    kind: 'image',
                    name: obj.name || 'image',
                    mimeType: parsed?.mimeType || 'image/png',
                    dataUrl: obj.imageData
                }
            }
            if (assetId && assetsToPack[assetId]) {
                const updated = { ...obj, imageAssetId: assetId }
                delete updated.imageData
                return updated
            }
            return obj
        })

        return clip
    })

    const referencedAssetIds = new Set<string>()
    for (const clip of normalizedClips) {
        if (clip.scene.background.imageAssetId) {
            referencedAssetIds.add(clip.scene.background.imageAssetId)
        }
        if (clip.scene.audio?.assetId) {
            referencedAssetIds.add(clip.scene.audio.assetId)
        }
        for (const obj of clip.scene.objects) {
            if (obj.imageAssetId) referencedAssetIds.add(obj.imageAssetId)
        }
    }

    const cleanDesignerObjects = designerObjects
        ? cloneDesignerObjects(designerObjects).map(obj => {
            if (obj.kind === 'image' && obj.imageData) {
                let assetId = obj.imageAssetId
                if (!assetId || !assetsToPack[assetId]) {
                    assetId = assetId || generateUniqueId('asset_img')
                    const parsed = dataUrlToBytes(obj.imageData)
                    assetsToPack[assetId] = {
                        id: assetId,
                        kind: 'image',
                        name: obj.name || 'image',
                        mimeType: parsed?.mimeType || 'image/png',
                        dataUrl: obj.imageData
                    }
                }
                referencedAssetIds.add(assetId)
                const copy = { ...obj, imageAssetId: assetId }
                delete copy.imageData
                return copy
            }
            if (obj.imageAssetId) referencedAssetIds.add(obj.imageAssetId)
            return obj
        })
        : undefined

    const assetManifest: ArchiveAssetManifestEntry[] = []
    for (const assetId of referencedAssetIds) {
        const asset = assetsToPack[assetId]
        if (!asset) continue
        const decoded = dataUrlToBytes(asset.dataUrl)
        if (!decoded) continue

        const ext = extensionFromMimeType(decoded.mimeType || asset.mimeType)
        const folder = asset.kind === 'audio' ? 'assets/audio' : 'assets/images'
        const path = `${folder}/${asset.id}.${ext}`

        entries.push({ path, data: decoded.bytes })
        assetManifest.push({
            id: asset.id,
            kind: asset.kind,
            name: asset.name,
            mimeType: decoded.mimeType || asset.mimeType,
            path,
            width: asset.width,
            height: asset.height,
            durationSec: asset.durationSec
        })
    }

    const clipIndex = normalizedClips.map((clip, order) => {
        const scenePath = `scenes/${clip.scene.id}.scene.json`
        entries.push({
            path: scenePath,
            data: JSON.stringify(clip.scene, null, 2)
        })
        return {
            id: clip.id,
            name: clip.name,
            order,
            fps: clip.fps,
            durationFrames: clip.durationFrames,
            notes: clip.notes,
            sceneId: clip.scene.id,
            sceneFile: scenePath
        }
    })

    const metadata: ProjectMetadata = {
        app: 'SoftAni',
        appVersion: '3.0.0',
        formatVersion: '3.0',
        projectName,
        createdAt: nowIso,
        updatedAt: nowIso,
        defaultMode: 'animator'
    }

    const cleanPresets = presets !== undefined ? clonePresets(presets) : undefined

    const projectManifest = {
        app: 'SoftAni',
        formatVersion: '3.0',
        projectName,
        updatedAt: nowIso,
        activeClipId: sequence.activeClipId ?? normalizedClips[0]?.id ?? null,
        clips: clipIndex,
        assets: assetManifest,
        designerObjects: cleanDesignerObjects,
        presets: cleanPresets
    }

    entries.push({
        path: 'metadata.json',
        data: JSON.stringify(metadata, null, 2)
    })
    entries.push({
        path: 'project.json',
        data: JSON.stringify(projectManifest, null, 2)
    })

    return createZipArchive(entries)
}

/**
 * Exports a multi-scene SoftAni project as a ZIP-based .ffproj file download.
 */
export function exportStudioProjectArchive(
    sequence: AnimationSequence,
    projectName = 'SoftAni Studio Project',
    filename = 'project.ffproj',
    designerObjects?: DesignerObject[],
    presets?: DesignerPreset[]
): Blob {
    const zipBytes = buildProjectArchiveBytes(sequence, projectName, designerObjects, presets)
    const copy = new Uint8Array(zipBytes.byteLength)
    copy.set(zipBytes)
    const blob = new Blob([copy], { type: 'application/zip' })
    const finalName = filename.endsWith('.ffproj') ? filename : `${filename}.ffproj`
    downloadBlob(blob, finalName)
    return blob
}

/**
 * Exports single or selected object(s) as reusable .ffobj.
 */
export function exportObjectJson(
    objects: DesignerObject[],
    objectName = 'object',
    filename = 'object.ffobj'
): void {
    const payload = {
        app: 'SoftAni',
        type: 'ffobj',
        formatVersion: '2.0',
        name: objectName,
        createdAt: new Date().toISOString(),
        objects
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json'
    })
    downloadBlob(blob, filename.endsWith('.ffobj') || filename.endsWith('.json') ? filename : `${filename}.ffobj`)
}
