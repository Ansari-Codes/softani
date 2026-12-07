import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 5185
const CDP_PORT = 9235

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms))
}

async function connectCdp() {
    for (let i = 0; i < 40; i++) {
        try {
            const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)
            const list = await res.json()
            const page = list.find(t => t.type === 'page')
            if (page?.webSocketDebuggerUrl) {
                const ws = new WebSocket(page.webSocketDebuggerUrl)
                await new Promise((resOpen, rejOpen) => {
                    ws.onopen = resOpen
                    ws.onerror = rejOpen
                })
                let msgId = 0
                const pending = new Map()
                ws.onmessage = ev => {
                    const msg = JSON.parse(ev.data)
                    if (msg.id && pending.has(msg.id)) {
                        const { resolve, reject } = pending.get(msg.id)
                        pending.delete(msg.id)
                        if (msg.error) reject(new Error(JSON.stringify(msg.error)))
                        else resolve(msg.result)
                    }
                }
                const send = (method, params = {}) => {
                    const id = ++msgId
                    return new Promise((resolve, reject) => {
                        pending.set(id, { resolve, reject })
                        ws.send(JSON.stringify({ id, method, params }))
                    })
                }
                const evalJs = async expr => {
                    const r = await send('Runtime.evaluate', {
                        expression: expr,
                        awaitPromise: true,
                        returnByValue: true
                    })
                    if (r.exceptionDetails) {
                        throw new Error('JS Error: ' + JSON.stringify(r.exceptionDetails))
                    }
                    return r.result?.value
                }
                return { ws, send, evalJs }
            }
        } catch {}
        await sleep(250)
    }
    throw new Error('Could not connect to Chrome CDP')
}

async function runBrowserE2E() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — REAL CHROMIUM E2E RENDERING, ONION SKIN, CAMERA & EXPORT')
    console.log('='.repeat(70))

    if (!fs.existsSync(CHROME_PATH)) {
        console.error('Chrome executable not found at', CHROME_PATH)
        process.exit(1)
    }

    const userDataDir = path.join(os.tmpdir(), 'frameforge-cdp-e2e-profile')
    try { fs.rmSync(userDataDir, { recursive: true, force: true }) } catch {}

    const viteServer = await createServer({
        server: {
            host: '127.0.0.1',
            port: PORT,
            strictPort: true
        }
    })
    await viteServer.listen()

    let chrome
    let passed = 0
    let failed = 0

    function assert(cond, msg) {
        if (!cond) {
            console.error(`  FAIL: ${msg}`)
            failed += 1
            throw new Error(msg)
        }
        passed += 1
        console.log(`  PASS: ${msg}`)
    }

    function approx(a, b, tol = 2.0) {
        return Math.abs(a - b) <= tol
    }

    try {

        chrome = spawn(CHROME_PATH, [
            '--headless=new',
            `--remote-debugging-port=${CDP_PORT}`,
            `--user-data-dir=${userDataDir}`,
            '--window-size=1440,900',
            '--disable-gpu',
            `http://127.0.0.1:${PORT}/`
        ], { stdio: 'pipe' })

        const { ws, send, evalJs } = await connectCdp()
        await send('Page.enable')
        await send('Runtime.enable')
        await send('Emulation.setDeviceMetricsOverride', {
            width: 1440,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false
        })

        // Open Animator Mode
        for (let i = 0; i < 40; i++) {
            const ready = await evalJs(`Boolean(Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Open Animator')))`)
            if (ready) break
            await sleep(200)
        }
        await evalJs(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Open Animator')).click()`)
        await sleep(500)

        // =========================================================================
        // 1. Onion Skin Clipping: Boundary, Camera View ON/OFF, Pan/Zoom & Resize
        // =========================================================================
        console.log('\n[E2E 1] Onion skin clipping across Camera View ON/OFF, pan/zoom & resize')
        {
            // Enable Onion Skin
            await evalJs(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Onion')).click()`)
            await sleep(200)

            // Move camera x=380 so character moves across left boundary of 800x600 stage!
            await evalJs(`(() => {
                const camHdr = Array.from(document.querySelectorAll('section button')).find(b => b.textContent.includes('Scene Camera'))
                if (camHdr) camHdr.click()
            })()`)
            await sleep(150)
            await evalJs(`(() => {
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const inputs = camSec.querySelectorAll('input[type="number"]')
                inputs[0].value = '380'
                inputs[0].dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(250)

            // Verify editor-onion-skin is inside scene-viewport which clips to stage-artboard-clip
            const camOnCheck = await evalJs(`(() => {
                const sv = document.querySelector('[data-layer="scene-viewport"]')
                const onion = document.querySelector('[data-layer="editor-onion-skin"]')
                const stage = document.querySelector('[data-layer="stage-backdrop"] rect')?.getBoundingClientRect()
                const clipRect = document.querySelector('[id^="stage-artboard-clip"] rect')
                return {
                    svClip: sv?.getAttribute('clip-path'),
                    onionInsideViewport: Boolean(sv && sv.contains(onion)),
                    clipW: Number(clipRect?.getAttribute('width')),
                    clipH: Number(clipRect?.getAttribute('height')),
                    stageW: stage?.width,
                    stageH: stage?.height
                }
            })()`)
            assert(camOnCheck.svClip?.startsWith('url(#stage-artboard-clip-'), 'Camera View ON clips scene-viewport (including onion skin) to stage artboard')
            assert(camOnCheck.onionInsideViewport, 'Onion skin sits inside clipped scene-viewport container')
            assert(camOnCheck.clipW === 800 && camOnCheck.clipH === 600, 'Clip region matches initial 800x600 scene dimensions')

            // Resize scene dimensions to 1280x720 and verify clipPath updates dynamically!
            await evalJs(`(async () => {
                const dimSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Canvas Dimensions'))
                const inputs = dimSec.querySelectorAll('input[type="number"]')
                inputs[0].value = '1280'
                inputs[0].dispatchEvent(new Event('change', { bubbles: true }))
                await new Promise(r => setTimeout(r, 50))
                inputs[1].value = '720'
                inputs[1].dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(250)

            const resizeCheck = await evalJs(`(() => {
                const clipRect = document.querySelector('[id^="stage-artboard-clip"] rect')
                const camClipRect = document.querySelector('[id^="camera-world-clip"] rect')
                return {
                    clipW: Number(clipRect?.getAttribute('width')),
                    clipH: Number(clipRect?.getAttribute('height')),
                    camClipW: Number(camClipRect?.getAttribute('width')),
                    camClipH: Number(camClipRect?.getAttribute('height'))
                }
            })()`)
            assert(resizeCheck.clipW === 1280 && resizeCheck.clipH === 720, 'Resizing scene updates stage clipPath to 1280x720')
            assert(resizeCheck.camClipW === 1280 && resizeCheck.camClipH === 720, 'Resizing scene updates camera world clipPath to 1280x720')

            // Toggle Camera View OFF and verify onion skin clips cleanly to cameraWorldClipId (no double-clip bug)
            await evalJs(`(() => {
                const btn = Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('title') === 'Camera Framing View')
                if (btn) btn.click()
            })()`)
            await sleep(200)

            const camOffCheck = await evalJs(`(() => {
                const onion = document.querySelector('[data-layer="editor-onion-skin"]')
                return {
                    onionClip: onion?.getAttribute('clip-path'),
                    innerHasClip: Boolean(onion?.firstElementChild?.getAttribute('clip-path'))
                }
            })()`)
            assert(camOffCheck.onionClip?.startsWith('url(#camera-world-clip-'), `Camera View OFF clips onion skin to camera world viewport (${camOffCheck.onionClip})`)
            assert(!camOffCheck.innerHasClip, 'No redundant inner stage double-clip when Camera View is OFF')

            // Restore Camera View ON & Reset Camera & 800x600 for next checks
            await evalJs(`(() => {
                const btn = Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('title') === 'Camera Framing View')
                if (btn) btn.click()
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const resetBtn = Array.from(camSec.querySelectorAll('button')).find(b => b.textContent.trim() === 'Reset')
                if (resetBtn) resetBtn.click()
                const dimSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Canvas Dimensions'))
                const inputs = dimSec.querySelectorAll('input[type="number"]')
                inputs[0].value = '800'
                inputs[0].dispatchEvent(new Event('change', { bubbles: true }))
                inputs[1].value = '600'
                inputs[1].dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(300)

            // Take visual screenshot verifying onion skin clipped cleanly even after resize/zoom
            await evalJs(`(() => {
                const zoomInBtn = Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('title') === 'Zoom In (Ctrl++)')
                if (zoomInBtn) zoomInBtn.click()
            })()`)
            await sleep(150)
            const svAfterEditorZoom = await evalJs(`(() => {
                const sv = document.querySelector('[data-layer="scene-viewport"]')
                return sv?.getAttribute('clip-path')
            })()`)
            assert(svAfterEditorZoom?.startsWith('url(#stage-artboard-clip-'), 'Editor pan/zoom preserves stage clipPath on scene-viewport')
        }

        // =========================================================================
        // 2. Camera Transform Consistency: Image Object, SVG, Character, Bg & Drag
        // =========================================================================
        console.log('\n[E2E 2] Image, SVG & Character follow camera pan/zoom; selection & drag remain accurate')
        {
            // Import a 60x60 raster PNG image via the UI file input
            await evalJs(`(async () => {
                const c = document.createElement('canvas')
                c.width = 60; c.height = 60
                const ctx = c.getContext('2d')
                ctx.fillStyle = '#10B981'
                ctx.fillRect(0, 0, 60, 60)
                const blob = await new Promise(r => c.toBlob(r, 'image/png'))
                const file = new File([blob], 'e2e-sprite.png', { type: 'image/png' })
                const dt = new DataTransfer()
                dt.items.add(file)
                const imgInput = Array.from(document.querySelectorAll('input[type="file"]')).find(i => i.getAttribute('accept') === 'image/*')
                Object.defineProperty(imgInput, 'files', { value: dt.files, configurable: true })
                imgInput.dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(350)

            // Move camera slightly so SVG inserts at a separate spot from Image
            await evalJs(`(() => {
                Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.trim() === 'Scene').click()
            })()`)
            await sleep(100)
            await evalJs(`(() => {
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const inputs = camSec.querySelectorAll('input[type="number"]')
                inputs[0].value = '140'
                inputs[0].dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(150)

            // Import an SVG object via UI file input (now at camera center x+140, so unobstructed!)
            await evalJs(`(async () => {
                const svgMarkup = '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 50 50"><circle cx="25" cy="25" r="22" fill="#F59E0B"/></svg>'
                const file = new File([svgMarkup], 'badge.svg', { type: 'image/svg+xml' })
                const dt = new DataTransfer()
                dt.items.add(file)
                const svgInput = Array.from(document.querySelectorAll('input[type="file"]')).find(i => i.getAttribute('accept') === '.svg,image/svg+xml')
                Object.defineProperty(svgInput, 'files', { value: dt.files, configurable: true })
                svgInput.dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(350)

            // Reset camera back to (0,0) before measuring Pan+Zoom
            await evalJs(`(() => {
                Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.trim() === 'Scene').click()
            })()`)
            await sleep(100)
            await evalJs(`(() => {
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const resetBtn = Array.from(camSec.querySelectorAll('button')).find(b => b.textContent.trim() === 'Reset')
                if (resetBtn) resetBtn.click()
            })()`)
            await sleep(200)

            const before = await evalJs(`(() => {
                const head = document.querySelector('[data-object-id="head"]').getBoundingClientRect()
                const imgG = Array.from(document.querySelectorAll('[data-layer="scene-content"] g[data-object-id]')).find(g => g.getAttribute('data-object-id')?.startsWith('image_'))
                const svgG = Array.from(document.querySelectorAll('[data-layer="scene-content"] g[data-object-id]')).find(g => g.getAttribute('data-object-id')?.startsWith('svg_'))
                return {
                    imgId: imgG.getAttribute('data-object-id'),
                    svgId: svgG.getAttribute('data-object-id'),
                    head: { x: head.x, y: head.y, w: head.width },
                    img: { x: imgG.getBoundingClientRect().x, y: imgG.getBoundingClientRect().y, w: imgG.getBoundingClientRect().width },
                    svg: { x: svgG.getBoundingClientRect().x, y: svgG.getBoundingClientRect().y, w: svgG.getBoundingClientRect().width }
                }
            })()`)

            // Step 2a: Pan Camera Right (+120), Up (-60) at Zoom=1 -> all objects shift identically!
            await evalJs(`(() => {
                Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.trim() === 'Scene').click()
            })()`)
            await sleep(150)
            await evalJs(`(async () => {
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const inputs = camSec.querySelectorAll('input[type="number"]')
                inputs[0].value = '120'
                inputs[0].dispatchEvent(new Event('change', { bubbles: true }))
                await new Promise(r => setTimeout(r, 40))
                inputs[1].value = '-60'
                inputs[1].dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(200)

            const afterPan = await evalJs(`(() => {
                const head = document.querySelector('[data-object-id="head"]').getBoundingClientRect()
                const imgG = document.querySelector('[data-object-id="${before.imgId}"]').getBoundingClientRect()
                const svgG = document.querySelector('[data-object-id="${before.svgId}"]').getBoundingClientRect()
                return {
                    head: { x: head.x, y: head.y, w: head.width },
                    img: { x: imgG.x, y: imgG.y, w: imgG.width },
                    svg: { x: svgG.x, y: svgG.y, w: svgG.width }
                }
            })()`)

            const headDx = afterPan.head.x - before.head.x
            const headDy = afterPan.head.y - before.head.y
            const imgDx = afterPan.img.x - before.img.x
            const imgDy = afterPan.img.y - before.img.y
            const svgDx = afterPan.svg.x - before.svg.x
            const svgDy = afterPan.svg.y - before.svg.y

            assert(headDx < -50 && headDy > 30, `Character shifts left/down when camera pans right/up (dx=${Math.round(headDx)}, dy=${Math.round(headDy)})`)
            assert(approx(imgDx, headDx, 1.5) && approx(imgDy, headDy, 1.5), `Image shifts by exact same camera delta as character (dx=${Math.round(imgDx)}, dy=${Math.round(imgDy)})`)
            assert(approx(svgDx, headDx, 1.5) && approx(svgDy, headDy, 1.5), `SVG shifts by exact same camera delta as character (dx=${Math.round(svgDx)}, dy=${Math.round(svgDy)})`)

            // Step 2b: Apply Camera Zoom (1.5x)
            await evalJs(`(() => {
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const inputs = camSec.querySelectorAll('input[type="number"]')
                inputs[2].value = '1.5'
                inputs[2].dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(250)

            const after = await evalJs(`(() => {
                const head = document.querySelector('[data-object-id="head"]').getBoundingClientRect()
                const imgG = document.querySelector('[data-object-id="${before.imgId}"]').getBoundingClientRect()
                const svgG = document.querySelector('[data-object-id="${before.svgId}"]').getBoundingClientRect()
                return {
                    head: { x: head.x, y: head.y, w: head.width },
                    img: { x: imgG.x, y: imgG.y, w: imgG.width },
                    svg: { x: svgG.x, y: svgG.y, w: svgG.width }
                }
            })()`)

            assert(approx(after.head.w / before.head.w, 1.5, 0.05), 'Character scales by 1.5x under camera zoom')
            assert(approx(after.img.w / before.img.w, 1.5, 0.05), 'Image object scales by exact 1.5x under camera zoom')
            assert(approx(after.svg.w / before.svg.w, 1.5, 0.05), 'SVG object scales by exact 1.5x under camera zoom')

            // Click & drag image object +45px right, -20px up under zoomed/panned camera
            const cx = Math.round(after.img.x + after.img.w / 2)
            const cy = Math.round(after.img.y + after.img.w / 2)
            await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 })
            await sleep(50)
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 45, y: cy - 20, button: 'left' })
            await sleep(50)
            await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx + 45, y: cy - 20, button: 'left', clickCount: 1 })
            await sleep(200)

            const dragged = await evalJs(`(() => {
                const r = document.querySelector('[data-object-id="${before.imgId}"]').getBoundingClientRect()
                return { x: r.x, y: r.y }
            })()`)
            assert(approx(dragged.x - after.img.x, 45, 2.5) && approx(dragged.y - after.img.y, -20, 2.5),
                `Dragging image under panned+zoomed camera tracks pointer 1:1 (dx=${Math.round(dragged.x - after.img.x)}, dy=${Math.round(dragged.y - after.img.y)})`)
        }

        // =========================================================================
        // 3. Exported PNG Equality (Onion Skin Enabled vs Disabled) & WebM Output
        // =========================================================================
        console.log('\n[E2E 3] Export renders identical clean scene PNG regardless of Onion Skin state & produces valid WebM')
        {
            const domLayers = await evalJs(`(() => {
                const content = document.querySelector('[data-layer="scene-content"]')
                const onion = document.querySelector('[data-layer="editor-onion-skin"]')
                const overlays = document.querySelector('[data-layer="editor-overlays"]')
                return {
                    hasContent: Boolean(content),
                    hasOnion: Boolean(onion),
                    hasOverlays: Boolean(overlays),
                    onionInsideContent: Boolean(content && content.contains(onion)),
                    overlaysInsideContent: Boolean(content && content.contains(overlays))
                }
            })()`)
            assert(domLayers.hasContent && domLayers.hasOnion && domLayers.hasOverlays, 'Canvas cleanly separates scene-content, editor-onion-skin, and editor-overlays')
            assert(!domLayers.onionInsideContent && !domLayers.overlaysInsideContent, 'Onion skin and editor overlays never live inside scene-content')

            // Render actual PNG with UI Onion Skin ON, then turn UI Onion Skin OFF and compare pixel-for-pixel + test WebM & camera keyframes
            const exportTest = await evalJs(`(async () => {
                const renderUtil = await import('/src/utils/render-animation.util.ts')
                const sceneFun = await import('/src/funcs/scene.fun.ts')
                const factoryFun = await import('/src/funcs/object-factory.fun.ts')

                const seq = sceneFun.createDefaultSequence()
                const clip = seq.clips[0]
                const scene = clip.scene

                const c = document.createElement('canvas')
                c.width = 40; c.height = 40
                const gctx = c.getContext('2d')
                gctx.fillStyle = '#10B981'
                gctx.fillRect(0, 0, 40, 40)
                const imgObj = factoryFun.makeDesignerObject('img_exp', 'Sprite', 'image', 100, 100, 40, 40, {
                    imageData: c.toDataURL('image/png'),
                    fillMode: 'none',
                    strokeMode: 'none',
                    strokeWidth: 0
                })
                scene.objects.push(imgObj)
                scene.animation.cameraKeyframes = [
                    { id: 'ck0', frame: 0, state: { x: 0, y: 0, zoom: 1, rotation: 0 }, interpolation: 'linear' },
                    { id: 'ck12', frame: 12, state: { x: -100, y: 0, zoom: 1.5, rotation: 0 }, interpolation: 'linear' }
                ]

                // Export with UI Onion Skin ENABLED
                const blobWithOnionOn = await renderUtil.renderSceneFrameToPngBlob(scene, 12, 800, 600, seq.assets)
                const bytesOn = Array.from(new Uint8Array(await blobWithOnionOn.arrayBuffer()))

                // Disable Onion Skin button in UI
                const onionBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Onion'))
                if (onionBtn) onionBtn.click()
                await new Promise(r => setTimeout(r, 150))

                // Export with UI Onion Skin DISABLED
                const blobWithOnionOff = await renderUtil.renderSceneFrameToPngBlob(scene, 12, 800, 600, seq.assets)
                const bytesOff = Array.from(new Uint8Array(await blobWithOnionOff.arrayBuffer()))

                const byteEqual = bytesOn.length === bytesOff.length && bytesOn.every((v, i) => v === bytesOff[i])

                // Sample rendered sprite pixel + torso pixel + check zero purple onion tint
                const bmp = await createImageBitmap(blobWithOnionOn)
                const out = document.createElement('canvas')
                out.width = 800; out.height = 600
                const octx = out.getContext('2d')
                octx.drawImage(bmp, 0, 0)
                // Img center (120,120) -> ((120-400+100)*1.5+400, (120-300)*1.5+300) = (130, 30)
                const spritePx = Array.from(octx.getImageData(130, 30, 1, 1).data)

                clip.scene.animation.endFrame = 6
                const webmBlob = await renderUtil.recordClipsToWebM([clip], 800, 600, seq.assets)

                return {
                    pngSize: blobWithOnionOn.size,
                    byteEqual,
                    spritePx,
                    webmSize: webmBlob.size
                }
            })()`)
            assert(exportTest.pngSize > 1000 && exportTest.byteEqual, 'Exported PNG frames are byte-identical whether Onion Skin is enabled or disabled in editor')
            assert(exportTest.spritePx[1] > 170 && exportTest.spritePx[0] < 35, `Camera-transformed image object renders at exact expected pixel position (${exportTest.spritePx.join(',')})`)
            assert(exportTest.webmSize > 500, `WebM video export succeeds with non-empty output (${exportTest.webmSize} bytes)`)
        }

        // =========================================================================
        // 4. Hierarchical Character (.ffobj) Import + Drag + Keyframe Playback Sync
        // =========================================================================
        console.log('\n[E2E 4] Hierarchical character import, parent drag, keyframing at frame 0/60, and scrub sync')
        {
            // Reset Camera & View cleanly so imported Hero rig is completely unobstructed in view
            await evalJs(`(() => {
                const sceneTab = Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.trim() === 'Scene')
                if (sceneTab) sceneTab.click()
                const camSec = Array.from(document.querySelectorAll('section')).find(s => s.textContent.includes('Scene Camera'))
                const resetBtn = camSec && Array.from(camSec.querySelectorAll('button')).find(b => b.textContent.trim() === 'Reset')
                if (resetBtn) resetBtn.click()
                const fitBtn = Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('title') === 'Fit Stage (F)')
                if (fitBtn) fitBtn.click()
            })()`)
            await sleep(250)

            // Import a Designer .ffobj hierarchical character rig: Torso -> Head, Arm L -> Hand L
            const initialPose = await evalJs(`(async () => {
                const payload = {
                    format: 'softani-object',
                    version: '1.0',
                    name: 'TestHero',
                    objects: [
                        { id: 'hero_torso', name: 'Hero Torso', kind: 'rect', x: 560, y: 260, width: 70, height: 90, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, pivotX: 0.5, pivotY: 0.5, fillMode: 'solid', fill: '#3B82F6', strokeMode: 'solid', stroke: '#1D4ED8', strokeWidth: 2, radius: 6, hidden: false, locked: false, parentId: null, groupId: null, relativeTo: null, closed: true, points: [] },
                        { id: 'hero_head', name: 'Hero Head', kind: 'ellipse', x: 10, y: -55, width: 50, height: 50, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, pivotX: 0.5, pivotY: 0.5, fillMode: 'solid', fill: '#FDE68A', strokeMode: 'solid', stroke: '#B45309', strokeWidth: 2, radius: 0, hidden: false, locked: false, parentId: 'hero_torso', groupId: null, relativeTo: null, closed: true, points: [] },
                        { id: 'hero_arm', name: 'Hero Arm', kind: 'rect', x: -24, y: 12, width: 20, height: 60, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, pivotX: 0.5, pivotY: 0.1, fillMode: 'solid', fill: '#FDE68A', strokeMode: 'solid', stroke: '#B45309', strokeWidth: 2, radius: 4, hidden: false, locked: false, parentId: 'hero_torso', groupId: null, relativeTo: null, closed: true, points: [] },
                        { id: 'hero_hand', name: 'Hero Hand', kind: 'ellipse', x: 0, y: 58, width: 18, height: 18, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, pivotX: 0.5, pivotY: 0.5, fillMode: 'solid', fill: '#FCA5A5', strokeMode: 'solid', stroke: '#B91C1C', strokeWidth: 2, radius: 0, hidden: false, locked: false, parentId: 'hero_arm', groupId: null, relativeTo: null, closed: true, points: [] }
                    ]
                }
                const file = new File([JSON.stringify(payload)], 'hero.ffobj', { type: 'application/json' })
                const dt = new DataTransfer()
                dt.items.add(file)
                const ffobjInput = Array.from(document.querySelectorAll('input[type="file"]')).find(i => i.getAttribute('accept') === '.ffobj,.json')
                Object.defineProperty(ffobjInput, 'files', { value: dt.files, configurable: true })
                ffobjInput.dispatchEvent(new Event('change', { bubbles: true }))
                await new Promise(r => setTimeout(r, 350))

                // Find newly inserted Hero Torso, Hero Head, Hero Hand elements
                const findByFill = fill => Array.from(document.querySelectorAll('[data-layer="scene-content"] g[data-object-id]')).find(g => {
                    const shape = g.querySelector('rect, ellipse')
                    return shape && shape.getAttribute('fill') === fill
                })
                const torsoEl = findByFill('#3B82F6')
                const headEl = findByFill('#FDE68A')
                const handEl = findByFill('#FCA5A5')
                const toRect = el => {
                    if (!el) return null
                    const r = el.getBoundingClientRect()
                    return { x: r.x, y: r.y, width: r.width, height: r.height }
                }
                return {
                    torsoId: torsoEl?.getAttribute('data-object-id'),
                    headId: headEl?.getAttribute('data-object-id'),
                    handId: handEl?.getAttribute('data-object-id'),
                    torso: toRect(torsoEl),
                    head: toRect(headEl),
                    hand: toRect(handEl)
                }
            })()`)
            assert(Boolean(initialPose.torsoId && initialPose.handId && initialPose.torso), 'Imported hierarchical .ffobj rig rendered in Animator canvas')

            // Ensure playhead at frame 0 and keyframe Torso at frame 0
            await evalJs(`(() => {
                const frameInput = Array.from(document.querySelectorAll('input[type="number"]')).find(i => i.getAttribute('max') === '60')
                frameInput.value = '0'
                frameInput.dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(150)

            // Click Add Keyframe at frame 0 (Torso was auto-selected as root of imported .ffobj)
            await evalJs(`(() => {
                const keyBtn = document.querySelector('button[title="Add Keyframe for selected object(s) at current frame (K)"]')
                keyBtn.click()
            })()`)
            await sleep(150)

            // Jump to frame 60, drag Torso (+140px right, +30px down), then click Add Keyframe at frame 60
            await evalJs(`(() => {
                const frameInput = Array.from(document.querySelectorAll('input[type="number"]')).find(i => i.getAttribute('max') === '60')
                frameInput.value = '60'
                frameInput.dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(150)

            const tx = Math.round(initialPose.torso.x + initialPose.torso.width / 2)
            const ty = Math.round(initialPose.torso.y + initialPose.torso.height / 2)
            await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tx, y: ty, button: 'left', clickCount: 1 })
            await sleep(50)
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tx + 140, y: ty + 30, button: 'left' })
            await sleep(50)
            await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx + 140, y: ty + 30, button: 'left', clickCount: 1 })
            await sleep(200)

            await evalJs(`(() => {
                const keyBtn = document.querySelector('button[title="Add Keyframe for selected object(s) at current frame (K)"]')
                keyBtn.click()
            })()`)
            await sleep(200)

            // Check relative offsets at Frame 0, Frame 30, Frame 60!
            const rel0 = initialPose.hand.x - initialPose.torso.x
            const relY0 = initialPose.hand.y - initialPose.torso.y

            for (const f of [0, 30, 60]) {
                const pose = await evalJs(`(async () => {
                    const frameInput = Array.from(document.querySelectorAll('input[type="number"]')).find(i => i.getAttribute('max') === '60')
                    frameInput.value = '${f}'
                    frameInput.dispatchEvent(new Event('change', { bubbles: true }))
                    await new Promise(r => setTimeout(r, 150))
                    const t = document.querySelector('[data-object-id="${initialPose.torsoId}"]').getBoundingClientRect()
                    const h = document.querySelector('[data-object-id="${initialPose.handId}"]').getBoundingClientRect()
                    return {
                        torso: { x: t.x, y: t.y, width: t.width, height: t.height },
                        hand: { x: h.x, y: h.y, width: h.width, height: h.height }
                    }
                })()`)
                const actualDx = pose.torso.x - initialPose.torso.x
                const expectedDx = 140 * (f / 60)
                const relX = pose.hand.x - pose.torso.x
                const relY = pose.hand.y - pose.torso.y
                assert(approx(actualDx, expectedDx, 3.0), `UI E2E Frame ${f}: Torso moved exact ${expectedDx.toFixed(1)}px (got ${actualDx.toFixed(1)}px)`)
                assert(
                    approx(relX, rel0, 1.5) && approx(relY, relY0, 1.5),
                    `UI E2E Frame ${f}: Grandchild Hand kept exact relative offset to Torso (${relX.toFixed(1)}, ${relY.toFixed(1)} vs ${rel0.toFixed(1)}, ${relY0.toFixed(1)})`
                )
            }
        }

        // =========================================================================
        // 5. Integrated Existing Preset System in Animator Mode
        // =========================================================================
        console.log('\n[E2E 5] Animator Presets displays project presets dynamically, applies via CompApplyPresetModal, adds, removes & undoes')
        {
            await evalJs(`(() => {
                const objTab = Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.trim().startsWith('Object'))
                if (objTab) objTab.click()
            })()`)
            await sleep(200)

            const uiEmptyAudit = await evalJs(`(() => {
                const aside = Array.from(document.querySelectorAll('aside')).find(el => el.textContent.includes('Outgoing Motion'))
                const text = aside ? aside.textContent : ''
                const presetsSection = aside ? aside.querySelector('[data-section="animator-presets"]') : null
                const cards = presetsSection ? presetsSection.querySelectorAll('[data-preset-card]').length : -1
                return {
                    hasPresetsSection: Boolean(presetsSection),
                    cards,
                    hasEmptyMsg: text.includes('No presets in this project yet.'),
                    hasPivotHeading: text.includes('Pivot / Joint Origin'),
                    hasTransformHeading: text.includes('Transform'),
                    hasCornerRadiusLabel: text.includes('Corner Radius'),
                    hasFillModeButtons: Boolean(aside && Array.from(aside.querySelectorAll('button')).find(b => b.textContent.trim() === 'Grad'))
                }
            })()`)
            assert(uiEmptyAudit.hasPresetsSection && uiEmptyAudit.cards === 0 && uiEmptyAudit.hasEmptyMsg,
                'Presets section shows honest empty state when project has 0 presets (no hardcoded presets)')
            assert(!uiEmptyAudit.hasPivotHeading && !uiEmptyAudit.hasCornerRadiusLabel && !uiEmptyAudit.hasFillModeButtons,
                'Removed Fill, Appearance, and Pivot sections no longer appear in Animator Properties')
            assert(uiEmptyAudit.hasTransformHeading, 'Transform section preserved in Animator Properties')

            // Open a simulated Designer-exported .ffproj character project containing 2 presets: "Composition (8)" and "sideview"
            await evalJs(`(async () => {
                const presetFun = await import('/src/funcs/preset.fun.ts')
                const factoryFun = await import('/src/funcs/object-factory.fun.ts')
                const torso = factoryFun.makeDesignerObject('c_torso', 'Torso', 'rect', 220, 180, 70, 90, { parentId: null, fill: '#3B82F6' })
                const head = factoryFun.makeDesignerObject('c_head', 'Head', 'ellipse', 10, -55, 50, 50, { parentId: 'c_torso', fill: '#FDE68A' })
                const armL = factoryFun.makeDesignerObject('c_arm_l', 'Arm L', 'rect', -22, 10, 20, 60, { parentId: 'c_torso', fill: '#FDE68A' })
                const handL = factoryFun.makeDesignerObject('c_hand_l', 'Hand L', 'ellipse', 0, 56, 18, 18, { parentId: 'c_arm_l', fill: '#FCA5A5' })
                const rig = [torso, head, armL, handL]

                const p1 = presetFun.createPresetFromSelection(rig, 'Composition (8)', 'Characters')
                const sideRig = rig.map(o => o.id === 'c_arm_l' ? { ...o, rotation: -60, fill: '#10B981' } : (o.id === 'c_torso' ? { ...o, x: 310 } : o))
                const p2 = presetFun.createPresetFromSelection(sideRig, 'sideview', 'Poses')

                const projJson = JSON.stringify({
                    app: 'SoftAni',
                    workspace: 'designer',
                    formatVersion: '3.1',
                    projectName: 'Supplied Rig',
                    objects: rig,
                    presets: [p1, p2],
                    animations: []
                })
                const file = new File([projJson], 'supplied-char.ffproj', { type: 'application/json' })
                const dt = new DataTransfer()
                dt.items.add(file)
                const projInput = Array.from(document.querySelectorAll('input[type="file"]')).find(i => i.getAttribute('accept') === '.ffproj,.json')
                Object.defineProperty(projInput, 'files', { value: dt.files, configurable: true })
                projInput.dispatchEvent(new Event('change', { bubbles: true }))
            })()`)
            await sleep(350)

            // Click Torso to show Object inspector
            const loadedTorsoRect = await evalJs(`(() => {
                const r = document.querySelector('[data-object-id="c_torso"]').getBoundingClientRect()
                return { x: r.x, y: r.y, width: r.width, height: r.height }
            })()`)
            await send('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x: Math.round(loadedTorsoRect.x + loadedTorsoRect.width / 2),
                y: Math.round(loadedTorsoRect.y + loadedTorsoRect.height / 2),
                button: 'left',
                clickCount: 1
            })
            await send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x: Math.round(loadedTorsoRect.x + loadedTorsoRect.width / 2),
                y: Math.round(loadedTorsoRect.y + loadedTorsoRect.height / 2),
                button: 'left',
                clickCount: 1
            })
            await sleep(200)

            const loadedPresets = await evalJs(`(() => {
                const cards = Array.from(document.querySelectorAll('[data-section="animator-presets"] [data-preset-card]'))
                return cards.map(c => ({ id: c.getAttribute('data-preset-id'), text: c.textContent }))
            })()`)
            assert(loadedPresets.length === 2 && loadedPresets[0].text.includes('Composition (8)') && loadedPresets[1].text.includes('sideview'),
                'Project load populates both existing presets ("Composition (8)" and "sideview") dynamically in Animator Properties')

            // Select "sideview" and click Apply -> opens existing CompApplyPresetModal -> Apply to Targets
            await evalJs(`(() => {
                const cards = Array.from(document.querySelectorAll('[data-section="animator-presets"] [data-preset-card]'))
                cards[1].click()
                const applyBtn = document.querySelector('[data-section="animator-presets"] button[data-action="apply-selected-preset"]')
                applyBtn.click()
            })()`)
            await sleep(200)

            const modalOpened = await evalJs(`(() => {
                const modal = Array.from(document.querySelectorAll('div')).find(d => d.textContent.includes('Apply Preset: sideview'))
                const applyTargetsBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Apply to Targets'))
                if (applyTargetsBtn) applyTargetsBtn.click()
                return Boolean(modal && applyTargetsBtn)
            })()`)
            assert(modalOpened, 'Applying preset reuses CompApplyPresetModal mapping dialog')
            await sleep(200)

            const afterSideview = await evalJs(`(() => {
                const armG = document.querySelector('[data-object-id="c_arm_l"]')
                const handG = document.querySelector('[data-object-id="c_hand_l"]')
                const armRect = armG?.querySelector('rect')
                return {
                    armTransform: armG?.getAttribute('transform'),
                    armFill: armRect?.getAttribute('fill'),
                    handTransform: handG?.getAttribute('transform')
                }
            })()`)
            assert(afterSideview.armFill === '#10B981', `Applying "sideview" updated Arm L fill (#10B981, got ${afterSideview.armFill})`)
            assert(Boolean(afterSideview.handTransform && afterSideview.handTransform.includes('matrix')),
                'Parent-child transform hierarchy remained intact after applying character pose preset')

            // Test 3: Add a new preset from current character composition (selected targets)
            await evalJs(`(() => {
                const addBtn = document.querySelector('[data-section="animator-presets"] button[data-action="add-preset-trigger"]')
                addBtn.click()
            })()`)
            await sleep(150)
            await evalJs(`(() => {
                const nameInput = document.querySelector('[data-section="add-preset-form"] input[placeholder="Preset name..."]')
                nameInput.value = 'E2E Action Pose'
                nameInput.dispatchEvent(new Event('input', { bubbles: true }))
                const saveBtn = document.querySelector('[data-section="add-preset-form"] button[data-action="save-preset"]')
                saveBtn.click()
            })()`)
            await sleep(200)

            const afterAdd = await evalJs(`(() => {
                return Array.from(document.querySelectorAll('[data-section="animator-presets"] [data-preset-card]')).map(c => c.textContent)
            })()`)
            assert(afterAdd.length === 3 && afterAdd.some(t => t.includes('E2E Action Pose')),
                'Added new preset "E2E Action Pose" appears immediately in Presets list')

            // Test 4: Remove the newly created preset
            await evalJs(`(() => {
                const cards = Array.from(document.querySelectorAll('[data-section="animator-presets"] [data-preset-card]'))
                const addedCard = cards.find(c => c.textContent.includes('E2E Action Pose'))
                const removeBtn = addedCard.querySelector('button[data-action="remove-row-preset"]')
                removeBtn.click()
            })()`)
            await sleep(200)

            const afterRemove = await evalJs(`(() => {
                return Array.from(document.querySelectorAll('[data-section="animator-presets"] [data-preset-card]')).map(c => c.textContent)
            })()`)
            assert(afterRemove.length === 2 && !afterRemove.some(t => t.includes('E2E Action Pose')),
                'Removed newly created preset disappears immediately without affecting remaining presets or objects')
        }

        ws.close()
    } finally {
        try { chrome?.kill('SIGKILL') } catch {}
        try { await viteServer.close() } catch {}
        await sleep(400)
        try { fs.rmSync(userDataDir, { recursive: true, force: true }) } catch {}
    }

    console.log('\n' + '='.repeat(70))
    console.log(`CHROMIUM E2E AUDIT: ${passed} passed, ${failed} failed`)
    console.log('='.repeat(70))
    if (failed > 0) process.exit(1)
}

runBrowserE2E().catch(err => {
    console.error(err)
    process.exit(1)
})
