import { createServer } from 'vite'

async function runRenderingCameraExportAudit() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — RENDERING, ONION SKIN, CAMERA & EXPORT AUDIT')
    console.log('='.repeat(70))

    const server = await createServer()
    const geomFun = await server.ssrLoadModule('/src/funcs/geometry.fun.ts')
    const renderFun = await server.ssrLoadModule('/src/funcs/rendering.fun.ts')
    const animFun = await server.ssrLoadModule('/src/funcs/animation.fun.ts')
    const sceneFun = await server.ssrLoadModule('/src/funcs/scene.fun.ts')
    const factoryFun = await server.ssrLoadModule('/src/funcs/object-factory.fun.ts')
    const exportUtil = await server.ssrLoadModule('/src/utils/export.util.ts')

    let passed = 0
    let failed = 0

    function assert(condition, message) {
        if (!condition) {
            console.error(`  FAIL: ${message}`)
            failed += 1
            throw new Error(message)
        }
        passed += 1
        console.log(`  PASS: ${message}`)
    }

    function approx(a, b, eps = 0.05) {
        return Math.abs(a - b) <= eps
    }

    try {
        // =========================================================================
        // TEST 1: UNIFIED COORDINATE PIPELINE (WORLD <-> CAMERA <-> SCREEN)
        // =========================================================================
        console.log('\n[Test 1] Unified World -> Camera -> Screen Coordinate Pipeline')
        {
            const cam = { x: 120, y: -40, zoom: 1.5, rotation: 0 }
            const vpOffset = { x: 50, y: 20 }
            const vpZoom = 0.8
            const worldPt = { x: 520, y: 310 }

            // Check exact formula: stage = (xw - cx - xc)*z + cx; screen = stage * vpZoom + vpOffset
            // cx = 400, cy = 300 -> stageX = (520 - 400 - 120)*1.5 + 400 = 400
            // stageY = (310 - 300 - (-40))*1.5 + 300 = 50*1.5 + 300 = 375
            const stagePt = geomFun.applyCameraToWorldPoint(worldPt, cam, 800, 600)
            assert(approx(stagePt.x, 400) && approx(stagePt.y, 375), `Forward camera maps (520,310) -> stage (${stagePt.x},${stagePt.y})`)

            const screenPt = geomFun.sceneWorldToScreen(worldPt, vpOffset, vpZoom, cam, 800, 600, true)
            assert(approx(screenPt.x, 400 * 0.8 + 50) && approx(screenPt.y, 375 * 0.8 + 20), 'Screen transforms camera stage coords via viewportOffset/Zoom')

            // Round-trip inverse conversion under combined pan + zoom + rotation
            const rotatedCam = { x: -75, y: 90, zoom: 2.25, rotation: 33 }
            const pTest = { x: 245, y: 410 }
            const mappedScreen = geomFun.sceneWorldToScreen(pTest, vpOffset, vpZoom, rotatedCam, 800, 600, true)
            const backWorld = geomFun.screenToSceneWorld(mappedScreen, vpOffset, vpZoom, rotatedCam, 800, 600, true)
            assert(approx(backWorld.x, pTest.x) && approx(backWorld.y, pTest.y), 'Inverse screenToSceneWorld recovers exact world coords under camera pan+zoom+rotation')

            assert(renderFun.isCameraIdentity({ x: 0, y: 0, zoom: 1, rotation: 0 }) === true, 'isCameraIdentity detects identity camera')
            assert(renderFun.isCameraIdentity(cam) === false, 'isCameraIdentity detects transformed camera')
        }

        // =========================================================================
        // TEST 2: UNIFIED HIERARCHICAL LOCAL -> WORLD TRANSFORMS IN ANIMATOR & DESIGNER
        // =========================================================================
        console.log('\n[Test 2] worldSvgTransform & Parent-Child Animation Evaluation')
        {
            const hierarchyFun = await server.ssrLoadModule('/src/funcs/hierarchy.fun.ts')
            const parent = factoryFun.makeDesignerObject('p1', 'Parent', 'rect', 200, 100, 100, 100, { parentId: null })
            // Local coordinates (60, 40) relative to parent at (200, 100) => world (260, 140)
            const child = factoryFun.makeDesignerObject('c1', 'Child', 'rect', 60, 40, 40, 40, { parentId: 'p1' })

            const animSvgT = renderFun.worldSvgTransform(child, [parent, child], true)
            assert(animSvgT === 'matrix(1 0 0 1 260 140)', `Hierarchical transform composes parent + local -> world (260, 140): ${animSvgT}`)

            // Evaluate animated parent moving +80px with parentId link
            const tracks = [{
                id: 'tr_p1',
                objectId: 'p1',
                keyframes: [
                    { id: 'k0', frame: 0, state: animFun.captureObjectState(parent), interpolation: 'linear' },
                    { id: 'k1', frame: 10, state: { ...animFun.captureObjectState(parent), x: 280 }, interpolation: 'linear' }
                ]
            }]
            const eval10 = animFun.evaluateSceneAtFrame([parent, child], tracks, 10)
            const evalChild = eval10.find(o => o.id === 'c1')
            const evalChildWorld = hierarchyFun.getWorldTransform(evalChild, eval10)
            assert(approx(evalChild.x, 60) && approx(evalChild.y, 40), `Local child coords stay unchanged at (60, 40), got (${evalChild.x}, ${evalChild.y})`)
            assert(approx(evalChildWorld.x, 340) && approx(evalChildWorld.y, 140), `parentId child world x follows parent cleanly (260 -> 340), got ${evalChildWorld.x}`)

            const worldBounds = geomFun.computeMultiBounds([evalChild], eval10, true)
            assert(approx(worldBounds.x, 340) && approx(worldBounds.y, 140), `Hierarchical computeMultiBounds(..., true) matches exact world (340, 140)`)
        }

        // =========================================================================
        // TEST 2B: PREV & NEXT FRAME EVALUATION + PARENT VISIBILITY PROPAGATION
        // =========================================================================
        console.log('\n[Test 2B] Prev/Next Frame Evaluation & Parent Visibility Propagation')
        {
            const hierarchyFun = await server.ssrLoadModule('/src/funcs/hierarchy.fun.ts')
            const parent = factoryFun.makeDesignerObject('gp', 'GroupParent', 'group', 100, 100, 100, 100, { parentId: null })
            // Local (20, 20) inside parent (100, 100) => world (120, 120)
            const child = factoryFun.makeDesignerObject('gc', 'ChildShape', 'rect', 20, 20, 40, 40, { parentId: 'gp' })
            const tracks = [
                {
                    id: 'tr_gp',
                    objectId: 'gp',
                    keyframes: [
                        { id: 'k0', frame: 0, state: { ...animFun.captureObjectState(parent), visible: false }, interpolation: 'hold' },
                        { id: 'k4', frame: 4, state: { ...animFun.captureObjectState(parent), visible: true, x: 160 }, interpolation: 'linear' }
                    ]
                },
                {
                    id: 'tr_gc',
                    objectId: 'gc',
                    keyframes: [
                        { id: 'kc0', frame: 0, state: animFun.captureObjectState(child), interpolation: 'linear' },
                        { id: 'kc6', frame: 6, state: { ...animFun.captureObjectState(child), y: 100 }, interpolation: 'linear' }
                    ]
                }
            ]

            // Current frame = 4: prevFrame=2 (parent hidden!), nextFrame=6 (parent visible at x=160, child local y=100 => world y=200)
            const evalPrev = animFun.evaluateSceneAtFrame([parent, child], tracks, 2)
            const prevChild = evalPrev.find(o => o.id === 'gc')
            assert(hierarchyFun.isAncestorHidden(prevChild, evalPrev) === true, 'Prev frame (2) marks child hidden via ancestor visibility when parent visibility keyframe is false')

            const evalNext = animFun.evaluateSceneAtFrame([parent, child], tracks, 6)
            const nextChild = evalNext.find(o => o.id === 'gc')
            const nextChildWorld = hierarchyFun.getWorldTransform(nextChild, evalNext)
            assert(
                !hierarchyFun.isAncestorHidden(nextChild, evalNext) &&
                approx(nextChildWorld.x, 180) &&
                approx(nextChildWorld.y, 200),
                `Next frame (6) evaluates child visible, world x=180, world y=200 (got ${nextChildWorld.x},${nextChildWorld.y})`
            )
        }

        // =========================================================================
        // TEST 3: SCENE EXPORT WITH IMAGES, TEXT, BACKGROUNDS, CAMERA & ZERO ONION SKIN
        // =========================================================================
        console.log('\n[Test 3] Export SVG Isolation, Camera Application & Valid XML Markup')
        {
            const scene = sceneFun.createDefaultSequence().clips[0].scene
            const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

            const imgObj = factoryFun.makeDesignerObject('img_1', 'Prop Photo', 'image', 50, 80, 120, 90, {
                imageData: samplePng,
                fillMode: 'none',
                strokeMode: 'none',
                strokeWidth: 0
            })
            const svgObj = factoryFun.makeDesignerObject('svg_1', 'Badge', 'svg', 500, 120, 64, 64, {
                svgData: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#22C55E"/></svg>',
                fillMode: 'none',
                strokeMode: 'none'
            })
            const txtObj = factoryFun.createObjectFromAddKind('text', { x: 400, y: 500 })

            scene.objects.push(imgObj, svgObj, txtObj)
            scene.background = {
                type: 'image',
                color: '#FFFFFF',
                imageDataUrl: samplePng,
                opacity: 1,
                fit: 'cover',
                fixedToViewport: false
            }

            // Animate camera at frame 12: panned (+150, -30) and zoomed 1.8x
            scene.animation.cameraKeyframes = [
                { id: 'ck0', frame: 0, state: { x: 0, y: 0, zoom: 1, rotation: 0 }, interpolation: 'linear' },
                { id: 'ck12', frame: 12, state: { x: 150, y: -30, zoom: 1.8, rotation: 0 }, interpolation: 'linear' }
            ]

            const evaluated12 = animFun.evaluateSceneAtFrame(scene.objects, scene.animation.tracks, 12)
            const cam12 = sceneFun.evaluateCameraAtFrame(scene.camera, scene.animation.cameraKeyframes, 12)
            assert(approx(cam12.x, 150) && approx(cam12.zoom, 1.8), 'Evaluated camera keyframe at frame 12 matches (150, -30, zoom 1.8)')

            const svgWorldBg = exportUtil.generateSceneSvgDocument(scene, evaluated12, {
                camera: cam12,
                applyCamera: true
            })

            const expectedCamTransform = renderFun.cameraContentSvgTransform(cam12, scene.width, scene.height)
            assert(svgWorldBg.includes(`<g transform="${expectedCamTransform}">`), 'Export wraps scene content with exact evaluated camera transform')

            // Ensure world-space background image AND image object AND SVG object AND character sit INSIDE the camera <g transform="...">
            const camGroupIdx = svgWorldBg.indexOf(`<g transform="${expectedCamTransform}">`)
            const bgImageIdx = svgWorldBg.indexOf(`preserveAspectRatio="xMidYMid slice" href="${samplePng}"`)
            const propImgIdx = svgWorldBg.indexOf(`href="${samplePng}"`)
            assert(bgImageIdx > camGroupIdx, 'World-space background image renders INSIDE camera transform group')
            assert(propImgIdx > camGroupIdx && svgWorldBg.includes('<image width="120" height="90"'), 'Image object renders INSIDE camera transform group')
            assert(svgWorldBg.indexOf('data:image/svg+xml;charset=utf-8,') > camGroupIdx, 'SVG object uses valid charset=utf-8 data URI inside camera transform')

            // Ensure ZERO duplicate fill attribute on <text>
            const textLineMatch = svgWorldBg.match(/<text [^>]+>/)
            assert(Boolean(textLineMatch), 'Export contains <text> element')
            const fillMatches = textLineMatch[0].match(/\bfill="/g) || []
            assert(fillMatches.length === 1, `Exported <text> has exactly 1 fill attribute (no malformed XML duplicate), got ${fillMatches.length}`)

            // Ensure ZERO onion skin colors / overlays in export
            assert(!svgWorldBg.includes('#A855F7') && !svgWorldBg.includes('#3B82F6') && !svgWorldBg.includes('onion'), 'Export SVG contains zero onion skin tints or overlays')

            // Test fixedToViewport = true: background image sits OUTSIDE camera transform group
            scene.background.fixedToViewport = true
            const svgFixedBg = exportUtil.generateSceneSvgDocument(scene, evaluated12, {
                camera: cam12,
                applyCamera: true
            })
            const fixedCamIdx = svgFixedBg.indexOf(`<g transform="${expectedCamTransform}">`)
            const fixedBgIdx = svgFixedBg.indexOf(`preserveAspectRatio="xMidYMid slice" href="${samplePng}"`)
            assert(fixedBgIdx > 0 && fixedBgIdx < fixedCamIdx, 'Viewport-fixed background image renders OUTSIDE camera transform group when fixedToViewport=true')
        }

        console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`)
        if (failed > 0) process.exitCode = 1
    } finally {
        await server.close()
    }
}

runRenderingCameraExportAudit().catch(err => {
    console.error(err)
    process.exit(1)
})
