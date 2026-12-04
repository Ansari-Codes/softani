import type { DesignerObject } from '@/app/designer/types'
import type {
    AnimationClip,
    AnimationScene,
    AnimationSettings,
    ObjectAnimation,
    ProjectAsset
} from '@/app/animator/types'
import { evaluateSceneAtFrame } from '@/funcs/animation.fun'
import { computeSequenceTiming, createDefaultBackground, createDefaultCamera, evaluateCameraAtFrame } from '@/funcs/scene.fun'
import { generateSceneSvgDocument } from './export.util'

async function loadSvgAsImage(svgString: string): Promise<{ img: HTMLImageElement; revoke: () => void }> {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()

    await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = e => reject(new Error('Failed to render SVG onto canvas: ' + String(e)))
        img.src = url
    })

    if (typeof img.decode === 'function') {
        await img.decode().catch(() => {})
    }

    return {
        img,
        revoke: () => URL.revokeObjectURL(url)
    }
}

/**
 * Renders an SVG string onto an HTMLCanvasElement at specified dimensions.
 */
export async function renderSvgToCanvas(
    svgString: string,
    width = 800,
    height = 600
): Promise<HTMLCanvasElement> {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D canvas context.')

    const { img, revoke } = await loadSvgAsImage(svgString)
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    revoke()

    return canvas
}

function buildLegacySceneWrapper(
    objects: DesignerObject[],
    animations: ObjectAnimation[],
    width: number,
    height: number,
    startFrame: number,
    endFrame: number,
    totalFrames: number,
    loop: boolean
): AnimationScene {
    return {
        id: 'legacy_render_scene',
        width,
        height,
        background: createDefaultBackground(),
        objects,
        animation: {
            startFrame,
            endFrame,
            totalFrames: Math.max(endFrame, totalFrames),
            loop,
            tracks: animations,
            cameraKeyframes: []
        },
        camera: createDefaultCamera(),
        audio: null
    }
}

/**
 * Evaluates a single frame and renders it to a PNG Blob (legacy signature preserved, rendered through scene pipeline).
 */
export async function renderFrameToPngBlob(
    objects: DesignerObject[],
    animations: ObjectAnimation[],
    frame: number,
    width = 800,
    height = 600
): Promise<Blob> {
    const evaluated = evaluateSceneAtFrame(objects, animations, frame)
    const scene = buildLegacySceneWrapper(objects, animations, width, height, 0, Math.max(frame, 60), Math.max(frame, 60), true)
    const svgString = generateSceneSvgDocument(scene, evaluated, {
        applyCamera: false,
        outputWidth: width,
        outputHeight: height
    })
    const canvas = await renderSvgToCanvas(svgString, width, height)

    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob) resolve(blob)
            else reject(new Error('Failed to generate PNG blob for frame ' + frame))
        }, 'image/png')
    })
}

/**
 * Evaluates a scene (objects, background, and camera) at a specific frame and renders it to PNG.
 */
export async function renderSceneFrameToPngBlob(
    scene: AnimationScene,
    frame: number,
    width?: number,
    height?: number,
    assets?: Record<string, ProjectAsset>
): Promise<Blob> {
    const outW = width ?? scene.width
    const outH = height ?? scene.height
    const evaluated = evaluateSceneAtFrame(scene.objects, scene.animation.tracks, frame)
    const camera = evaluateCameraAtFrame(scene.camera, scene.animation.cameraKeyframes, frame)
    const svgString = generateSceneSvgDocument(scene, evaluated, {
        assets,
        camera,
        applyCamera: true,
        outputWidth: outW,
        outputHeight: outH
    })

    const canvas = await renderSvgToCanvas(svgString, outW, outH)
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob) resolve(blob)
            else reject(new Error('Failed to generate PNG blob for frame ' + frame))
        }, 'image/png')
    })
}

async function drawSvgToCtx(
    ctx: CanvasRenderingContext2D,
    svgString: string,
    width: number,
    height: number
): Promise<void> {
    const { img, revoke } = await loadSvgAsImage(svgString)
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    revoke()
}

async function stopRecorderCleanly(
    recorder: MediaRecorder,
    chunks: Blob[],
    settleMs = 80
): Promise<Blob> {
    await new Promise(r => setTimeout(r, settleMs))
    if (recorder.state === 'recording') {
        try {
            recorder.requestData()
        } catch {
            // Some browsers disallow requestData right before stop
        }
    }
    return new Promise<Blob>(resolve => {
        recorder.onstop = () => {
            resolve(new Blob(chunks, { type: 'video/webm' }))
        }
        recorder.stop()
    })
}

function requestCanvasStreamFrame(stream: MediaStream): void {
    const track = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined
    if (track && typeof track.requestFrame === 'function') {
        track.requestFrame()
    }
}

/**
 * Records an animation directly in the browser to a WebM video file using MediaRecorder.
 */
export async function recordAnimationToWebM(
    objects: DesignerObject[],
    animations: ObjectAnimation[],
    settings: AnimationSettings,
    width = 800,
    height = 600,
    onProgress?: (progressPercent: number) => void
): Promise<Blob> {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D canvas context for recording.')

    const start = settings.startFrame
    const end = settings.endFrame
    const total = Math.max(1, end - start + 1)
    const frameDurationMs = 1000 / Math.max(1, settings.fps)

    const evalFirst = evaluateSceneAtFrame(objects, animations, start)
    const sceneFirst = buildLegacySceneWrapper(objects, animations, width, height, start, end, settings.totalFrames || end, settings.loop)
    await drawSvgToCtx(
        ctx,
        generateSceneSvgDocument(sceneFirst, evalFirst, {
            applyCamera: false,
            outputWidth: width,
            outputHeight: height
        }),
        width,
        height
    )

    const stream = canvas.captureStream(Math.max(1, settings.fps))
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm'

    const recorder = new MediaRecorder(stream, { mimeType })
    const chunks: Blob[] = []

    recorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) {
            chunks.push(e.data)
        }
    }

    recorder.start(100)

    for (let f = start; f <= end; f += 1) {
        if (f > start) {
            const evaluated = evaluateSceneAtFrame(objects, animations, f)
            const scene = buildLegacySceneWrapper(objects, animations, width, height, start, end, settings.totalFrames || end, settings.loop)
            const svgString = generateSceneSvgDocument(scene, evaluated, {
                applyCamera: false,
                outputWidth: width,
                outputHeight: height
            })
            await drawSvgToCtx(ctx, svgString, width, height)
        }
        requestCanvasStreamFrame(stream)

        if (onProgress) {
            const pct = Math.round(((f - start + 1) / total) * 100)
            onProgress(pct)
        }

        await new Promise(r => setTimeout(r, frameDurationMs))
    }

    return stopRecorderCleanly(recorder, chunks, Math.max(100, frameDurationMs))
}

/**
 * Records a single AnimationClip or an ordered array of AnimationClips to WebM
 * using each clip's scene dimensions, background, camera, and local frame timing.
 */
export async function recordClipsToWebM(
    clips: AnimationClip[],
    width = 800,
    height = 600,
    assets?: Record<string, ProjectAsset>,
    onProgress?: (progressPercent: number, statusText?: string) => void
): Promise<Blob> {
    if (clips.length === 0) {
        throw new Error('No clips available to export.')
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D canvas context for recording.')

    // Pre-paint initial frame before starting MediaRecorder so frame 0 is never dropped
    const firstClip = clips[0]
    const firstStart = firstClip.scene.animation.startFrame
    const firstEval = evaluateSceneAtFrame(firstClip.scene.objects, firstClip.scene.animation.tracks, firstStart)
    const firstCam = evaluateCameraAtFrame(firstClip.scene.camera, firstClip.scene.animation.cameraKeyframes, firstStart)
    await drawSvgToCtx(
        ctx,
        generateSceneSvgDocument(firstClip.scene, firstEval, {
            assets,
            camera: firstCam,
            applyCamera: true,
            outputWidth: width,
            outputHeight: height
        }),
        width,
        height
    )

    const firstFps = Math.max(1, firstClip.fps || 24)
    const stream = canvas.captureStream(firstFps)
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm'

    const recorder = new MediaRecorder(stream, { mimeType })
    const chunks: Blob[] = []

    recorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) {
            chunks.push(e.data)
        }
    }

    const timing = computeSequenceTiming(clips)
    const totalFrames = Math.max(1, timing.totalFrames)
    let renderedCount = 0

    recorder.start(100)

    for (let cIdx = 0; cIdx < clips.length; cIdx += 1) {
        const clip = clips[cIdx]
        const scene = clip.scene
        const start = scene.animation.startFrame
        const end = Math.max(start, scene.animation.endFrame)
        const frameDurationMs = 1000 / Math.max(1, clip.fps)

        for (let f = start; f <= end; f += 1) {
            if (!(cIdx === 0 && f === start)) {
                const evaluated = evaluateSceneAtFrame(scene.objects, scene.animation.tracks, f)
                const camera = evaluateCameraAtFrame(scene.camera, scene.animation.cameraKeyframes, f)
                const svgString = generateSceneSvgDocument(scene, evaluated, {
                    assets,
                    camera,
                    applyCamera: true,
                    outputWidth: width,
                    outputHeight: height
                })
                await drawSvgToCtx(ctx, svgString, width, height)
            }
            requestCanvasStreamFrame(stream)
            renderedCount += 1

            if (onProgress) {
                const pct = Math.round((renderedCount / totalFrames) * 100)
                onProgress(pct, `Encoding ${clip.name} (${renderedCount}/${totalFrames})`)
            }

            await new Promise(r => setTimeout(r, frameDurationMs))
        }
    }

    return stopRecorderCleanly(recorder, chunks, Math.max(120, 1000 / firstFps))
}
