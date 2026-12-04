import { createServer } from 'vite'

async function runHierarchyAnimationAudit() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — HIERARCHICAL PARENT-CHILD ANIMATION AUDIT')
    console.log('='.repeat(70))

    const server = await createServer()
    const animFun = await server.ssrLoadModule('/src/funcs/animation.fun.ts')
    const hierarchyFun = await server.ssrLoadModule('/src/funcs/hierarchy.fun.ts')
    const geomFun = await server.ssrLoadModule('/src/funcs/geometry.fun.ts')
    const factoryFun = await server.ssrLoadModule('/src/funcs/object-factory.fun.ts')
    const sceneFun = await server.ssrLoadModule('/src/funcs/scene.fun.ts')
    const exportUtil = await server.ssrLoadModule('/src/utils/export.util.ts')
    const importUtil = await server.ssrLoadModule('/src/utils/import.util.ts')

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

    function buildCharacterRig() {
        // Local coordinates matching Designer Mode .ffobj export hierarchy:
        // Torso (100, 150) -> Head, Left Arm -> Left Hand, Right Arm -> Right Hand, Left Leg, Right Leg
        const torso = factoryFun.makeDesignerObject('torso', 'Torso', 'rect', 100, 150, 80, 110, { parentId: null })
        const head = factoryFun.makeDesignerObject('head', 'Head', 'ellipse', 10, -65, 60, 60, { parentId: 'torso' })
        const armL = factoryFun.makeDesignerObject('arm_l', 'Left Arm', 'rect', -25, 10, 22, 70, {
            parentId: 'torso',
            pivotX: 0.5,
            pivotY: 0.1
        })
        const handL = factoryFun.makeDesignerObject('hand_l', 'Left Hand', 'ellipse', 1, 68, 20, 20, { parentId: 'arm_l' })
        const armR = factoryFun.makeDesignerObject('arm_r', 'Right Arm', 'rect', 83, 10, 22, 70, {
            parentId: 'torso',
            pivotX: 0.5,
            pivotY: 0.1
        })
        const handR = factoryFun.makeDesignerObject('hand_r', 'Right Hand', 'ellipse', 1, 68, 20, 20, { parentId: 'arm_r' })
        const legL = factoryFun.makeDesignerObject('leg_l', 'Left Leg', 'rect', 10, 110, 24, 80, { parentId: 'torso' })
        const legR = factoryFun.makeDesignerObject('leg_r', 'Right Leg', 'rect', 46, 110, 24, 80, { parentId: 'torso' })
        return [torso, head, armL, handL, armR, handR, legL, legR]
    }

    try {
        // =========================================================================
        // TEST 1: PARENT TRANSLATION WITH STATIC CHILDREN (EXACT BUG REPRO)
        // =========================================================================
        console.log('\n[Test 1] Parent Translation With Static Children (Frames 0..60)')
        {
            const rig = buildCharacterRig()
            const torso = rig.find(o => o.id === 'torso')
            const tracks = [{
                id: 'tr_torso',
                objectId: 'torso',
                keyframes: [
                    { id: 'k0', frame: 0, state: animFun.captureObjectState(torso), interpolation: 'linear' },
                    { id: 'k60', frame: 60, state: { ...animFun.captureObjectState(torso), x: 340, y: 210 }, interpolation: 'linear' }
                ]
            }]

            // Initial world positions recorded before keyframes move torso (+240, +60)
            const initialWorld = new Map(rig.map(o => [o.id, hierarchyFun.getWorldTransform(o, rig)]))

            for (const f of [0, 15, 30, 45, 60]) {
                const evalScene = animFun.evaluateSceneAtFrame(rig, tracks, f)
                const torsoEval = evalScene.find(o => o.id === 'torso')
                const progress = f / 60
                const expectedTorsoX = 100 + 240 * progress
                const expectedTorsoY = 150 + 60 * progress
                assert(
                    approx(torsoEval.x, expectedTorsoX) && approx(torsoEval.y, expectedTorsoY),
                    `Frame ${f}: Torso at (${torsoEval.x.toFixed(1)}, ${torsoEval.y.toFixed(1)})`
                )

                for (const childId of ['head', 'arm_l', 'hand_l', 'arm_r', 'hand_r', 'leg_l', 'leg_r']) {
                    const baseChild = rig.find(o => o.id === childId)
                    const evalChild = evalScene.find(o => o.id === childId)
                    // Local coordinates must never drift
                    assert(
                        approx(evalChild.x, baseChild.x) && approx(evalChild.y, baseChild.y),
                        `Frame ${f}: Child ${childId} local coords remain invariant (${evalChild.x}, ${evalChild.y})`
                    )
                    // World position = initial world + torso delta (zero double-transform!)
                    const world = hierarchyFun.getWorldTransform(evalChild, evalScene)
                    const w0 = initialWorld.get(childId)
                    assert(
                        approx(world.x, w0.x + 240 * progress) && approx(world.y, w0.y + 60 * progress),
                        `Frame ${f}: Child ${childId} world follows Torso exactly (${world.x.toFixed(1)}, ${world.y.toFixed(1)})`
                    )
                }
            }
        }

        // =========================================================================
        // TEST 2: DIRECT MANIPULATION / DRAG OF PARENT UPDATES ONLY TOP-MOST PARENT
        // =========================================================================
        console.log('\n[Test 2] Direct Manipulation & Collective World Translation Leave Children Untouched')
        {
            const rig = buildCharacterRig()
            const topIds = hierarchyFun.filterTopMostSelectedIds(['torso', 'head', 'hand_l'], rig)
            assert(topIds.length === 1 && topIds[0] === 'torso', 'filterTopMostSelectedIds reduces parent+descendant selection to [torso]')

            const afterDrag = hierarchyFun.applyCollectiveWorldTranslation(rig, rig, topIds, 240, 60)
            const draggedTorso = afterDrag.find(o => o.id === 'torso')
            const draggedHead = afterDrag.find(o => o.id === 'head')
            const draggedHandL = afterDrag.find(o => o.id === 'hand_l')
            assert(approx(draggedTorso.x, 340) && approx(draggedTorso.y, 210), 'Dragged torso local/world updated to (340, 210)')
            assert(approx(draggedHead.x, 10) && approx(draggedHead.y, -65), 'Head local coords remain (10, -65) after parent drag')
            assert(approx(draggedHandL.x, 1) && approx(draggedHandL.y, 68), 'Grandchild hand_l local coords remain (1, 68) after parent drag')

            const handWorld = hierarchyFun.getWorldTransform(draggedHandL, afterDrag)
            assert(approx(handWorld.x, 316) && approx(handWorld.y, 288), `Grandchild hand_l world moved cleanly (+240, +60) to (${handWorld.x}, ${handWorld.y})`)
        }

        // =========================================================================
        // TEST 3: MULTIPLE PLAYHEAD JUMPS FORWARD & BACKWARD (ZERO CUMULATIVE DRIFT)
        // =========================================================================
        console.log('\n[Test 3] Playhead Jumps & Deterministic Scrubbing (0 -> 60 -> 30 -> 0 -> 45 -> 0)')
        {
            const rig = buildCharacterRig()
            const torso = rig.find(o => o.id === 'torso')
            const tracks = [{
                id: 'tr_torso',
                objectId: 'torso',
                keyframes: [
                    { id: 'k0', frame: 0, state: animFun.captureObjectState(torso), interpolation: 'ease-in-out' },
                    { id: 'k60', frame: 60, state: { ...animFun.captureObjectState(torso), x: 500, y: 250, rotation: 30 }, interpolation: 'linear' }
                ]
            }]

            const scrubSeq = [0, 60, 30, 0, 45, 0, 60, 15]
            const refHandAt0 = hierarchyFun.getWorldTransform(rig.find(o => o.id === 'hand_l'), rig)
            const eval60Once = animFun.evaluateSceneAtFrame(rig, tracks, 60)
            const refHandAt60 = hierarchyFun.getWorldTransform(eval60Once.find(o => o.id === 'hand_l'), eval60Once)

            for (const f of scrubSeq) {
                const s = animFun.evaluateSceneAtFrame(rig, tracks, f)
                const hand = hierarchyFun.getWorldTransform(s.find(o => o.id === 'hand_l'), s)
                if (f === 0) {
                    assert(approx(hand.x, refHandAt0.x) && approx(hand.y, refHandAt0.y), 'Scrubbing back to frame 0 restores exact initial hand world pos')
                } else if (f === 60) {
                    assert(approx(hand.x, refHandAt60.x) && approx(hand.y, refHandAt60.y), 'Scrubbing back to frame 60 reproduces exact frame 60 hand world pos')
                }
            }
        }

        // =========================================================================
        // TEST 4: SIMULTANEOUS PARENT TRANSLATION + CHILD & GRANDCHILD ANIMATION
        // =========================================================================
        console.log('\n[Test 4] Parent Translation + Child Rotation + Grandchild Translation Together')
        {
            const rig = buildCharacterRig()
            const torso = rig.find(o => o.id === 'torso')
            const armR = rig.find(o => o.id === 'arm_r')
            const handR = rig.find(o => o.id === 'hand_r')

            const tracks = [
                {
                    id: 't_torso',
                    objectId: 'torso',
                    keyframes: [
                        { id: 'tk0', frame: 0, state: animFun.captureObjectState(torso), interpolation: 'linear' },
                        { id: 'tk40', frame: 40, state: { ...animFun.captureObjectState(torso), x: 300, y: 150 }, interpolation: 'linear' }
                    ]
                },
                {
                    id: 't_armR',
                    objectId: 'arm_r',
                    keyframes: [
                        { id: 'ak0', frame: 0, state: animFun.captureObjectState(armR), interpolation: 'linear' },
                        { id: 'ak40', frame: 40, state: { ...animFun.captureObjectState(armR), rotation: -90 }, interpolation: 'linear' }
                    ]
                },
                {
                    id: 't_handR',
                    objectId: 'hand_r',
                    keyframes: [
                        { id: 'hk0', frame: 0, state: animFun.captureObjectState(handR), interpolation: 'linear' },
                        { id: 'hk40', frame: 40, state: { ...animFun.captureObjectState(handR), scaleX: 1.5, scaleY: 1.5 }, interpolation: 'linear' }
                    ]
                }
            ]

            const s40 = animFun.evaluateSceneAtFrame(rig, tracks, 40)
            const evalArmR = s40.find(o => o.id === 'arm_r')
            const evalHandR = s40.find(o => o.id === 'hand_r')
            const handWorldMat = hierarchyFun.getWorldMatrix(evalHandR, s40)
            const armWorldMat = hierarchyFun.getWorldMatrix(evalArmR, s40)
            const handCenterWorld = hierarchyFun.transformPoint(handWorldMat, { x: 10, y: 10 })

            // Hand center in armR local coordinates: hand_r top-left is (1, 68), center at (1+10, 68+10) = (11, 78)
            const expectedFromArm = hierarchyFun.transformPoint(armWorldMat, { x: 11, y: 78 })
            assert(
                approx(handCenterWorld.x, expectedFromArm.x) && approx(handCenterWorld.y, expectedFromArm.y),
                `Grandchild Hand matrix equals WorldTransform(Torso) * LocalTransform(Arm) * LocalTransform(Hand): (${handCenterWorld.x.toFixed(2)}, ${handCenterWorld.y.toFixed(2)})`
            )
            const handWorldTf = hierarchyFun.getWorldTransform(evalHandR, s40)
            assert(approx(Math.abs(handWorldTf.rotation), 90) && approx(handWorldTf.scaleX, 1.5), 'Hand inherits -90 deg rotation from Arm while keeping 1.5x local scale')
        }

        // =========================================================================
        // TEST 5: PARENT ROTATION & SCALE (CHILDREN ORBIT & SCALE CORRECTLY AROUND PARENT PIVOT)
        // =========================================================================
        console.log('\n[Test 5] Parent Rotation (90 deg) & Scale (2x) Compose Through Nested Children')
        {
            const parent = factoryFun.makeDesignerObject('p', 'Parent', 'rect', 100, 100, 100, 100, {
                parentId: null,
                pivotX: 0.5,
                pivotY: 0.5
            })
            // Child positioned at local (100, 50) relative to parent: child top-left is at parent right edge middle
            const child = factoryFun.makeDesignerObject('c', 'Child', 'rect', 100, 40, 20, 20, { parentId: 'p' })

            const tracks = [{
                id: 'tp',
                objectId: 'p',
                keyframes: [
                    { id: 'k0', frame: 0, state: animFun.captureObjectState(parent), interpolation: 'linear' },
                    { id: 'k10', frame: 10, state: { ...animFun.captureObjectState(parent), rotation: 90, scaleX: 2, scaleY: 2 }, interpolation: 'linear' }
                ]
            }]

            const s10 = animFun.evaluateSceneAtFrame([parent, child], tracks, 10)
            const childPt = hierarchyFun.transformPoint(hierarchyFun.getWorldMatrix(s10[1], s10), { x: 10, y: 10 })
            // In parent local space: child center is (110, 50). Parent pivot is (50, 50), so vector = (60, 0).
            // Parent scaled 2x -> (120, 0), rotated +90 deg -> (0, 120).
            // Parent world pivot is (150, 150) -> expected child center = (150, 270)!
            assert(
                approx(childPt.x, 150) && approx(childPt.y, 270),
                `Child center orbits parent pivot cleanly after 2x scale + 90 deg rotation -> (150, 270), got (${childPt.x.toFixed(2)}, ${childPt.y.toFixed(2)})`
            )
        }

        // =========================================================================
        // TEST 6: REPARENTING PRESERVES WORLD TRANSFORM & CREATES NO CYCLES
        // =========================================================================
        console.log('\n[Test 6] Reparenting Preserves World Transform & Prevents Cycles')
        {
            const a = factoryFun.makeDesignerObject('a', 'A', 'rect', 100, 100, 80, 80, { parentId: null, rotation: 30 })
            const b = factoryFun.makeDesignerObject('b', 'B', 'rect', 50, 20, 40, 40, { parentId: 'a' })
            const c = factoryFun.makeDesignerObject('c', 'C', 'rect', 200, 120, 60, 60, { parentId: null, rotation: -15 })

            const worldCornerBefore = hierarchyFun.getWorldCorners(b, [a, b, c])
            const reparented = hierarchyFun.reparentObjectPreserveWorld([a, b, c], 'b', 'c')
            assert(reparented.ok, 'Reparenting B from A -> C succeeds')
            const newB = reparented.objects.find(o => o.id === 'b')
            assert(newB.parentId === 'c', 'B parentId updated to C')

            const worldCornerAfter = hierarchyFun.getWorldCorners(newB, reparented.objects)
            const cornerDrift = Math.hypot(worldCornerBefore[0].x - worldCornerAfter[0].x, worldCornerBefore[0].y - worldCornerAfter[0].y)
            assert(cornerDrift < 0.05, `Reparenting preserved world corner exactly (drift=${cornerDrift.toFixed(4)}px)`)

            assert(hierarchyFun.wouldCreateCycle('c', 'b', reparented.objects) === true, 'Cycle check blocks parenting ancestor under its child')
        }

        // =========================================================================
        // TEST 7: SVG SCENE EXPORT USES NESTED HIERARCHY WITHOUT DOUBLE OFFSET
        // =========================================================================
        console.log('\n[Test 7] SVG Export Uses Hierarchical Nested <g> Transforms')
        {
            const rig = buildCharacterRig()
            const torso = rig.find(o => o.id === 'torso')
            const tracks = [{
                id: 'tr_torso',
                objectId: 'torso',
                keyframes: [
                    { id: 'k0', frame: 0, state: animFun.captureObjectState(torso), interpolation: 'linear' },
                    { id: 'k20', frame: 20, state: { ...animFun.captureObjectState(torso), x: 300, y: 200 }, interpolation: 'linear' }
                ]
            }]
            const eval20 = animFun.evaluateSceneAtFrame(rig, tracks, 20)
            const scene = sceneFun.createEmptyScene({ width: 800, height: 600 })
            scene.objects = eval20
            const svg = exportUtil.generateSceneSvgDocument(scene, eval20)

            assert(svg.includes('<g id="torso"'), 'Export SVG contains Torso group')
            assert(svg.includes('<g id="arm_l"'), 'Export SVG contains nested Left Arm group')
            assert(svg.includes('<g id="hand_l"'), 'Export SVG contains nested Left Hand grandchild group')
            assert(svg.includes('translate(300 200)'), 'Torso <g> uses evaluated position translate(300 200)')
            assert(svg.includes('translate(-25 10)'), 'Child Arm <g> uses local coords (-25 10) nested inside Torso')
        }

        // =========================================================================
        // TEST 8: .ffproj SAVE / REOPEN ROUND-TRIP PRESERVES HIERARCHY & KEYFRAMES
        // =========================================================================
        console.log('\n[Test 8] Save & Reopen .ffproj Preserves Local Hierarchy & Evaluated Poses')
        {
            const rig = buildCharacterRig()
            const torso = rig.find(o => o.id === 'torso')
            const tracks = [{
                id: 'tr_torso',
                objectId: 'torso',
                keyframes: [
                    { id: 'k0', frame: 0, state: animFun.captureObjectState(torso), interpolation: 'linear' },
                    { id: 'k60', frame: 60, state: { ...animFun.captureObjectState(torso), x: 420, y: 260 }, interpolation: 'linear' }
                ]
            }]
            const scene = sceneFun.createEmptyScene({ width: 1280, height: 720 })
            scene.objects = rig
            scene.animation.tracks = tracks
            const clip = sceneFun.createClip('Walk', scene, 24)
            const seq = { clips: [clip], activeClipId: clip.id, assets: {} }

            const bytes = exportUtil.buildProjectArchiveBytes(seq, 'Hierarchy Rig Test')
            const file = new File([bytes], 'hierarchy-test.ffproj', { type: 'application/zip' })
            const loaded = await importUtil.parseProjectJson(file)

            const loadedScene = loaded.sequence.clips[0].scene
            const evalAt30 = animFun.evaluateSceneAtFrame(loadedScene.objects, loadedScene.animation.tracks, 30)
            const evalHand = evalAt30.find(o => o.id === 'hand_l')
            const handWorld = hierarchyFun.getWorldTransform(evalHand, evalAt30)
            // Frame 30 = midpoint of (100,150)->(420,260) = (260, 205). hand_l local offset from torso = (-25+1, 10+68) = (-24, 78)
            assert(
                approx(handWorld.x, 236) && approx(handWorld.y, 283),
                `Reloaded .ffproj evaluates hand_l world at midpoint to (236, 283), got (${handWorld.x.toFixed(1)}, ${handWorld.y.toFixed(1)})`
            )
        }

        console.log('\n' + '='.repeat(70))
        console.log(`SUMMARY: ${passed} passed, ${failed} failed`)
        console.log('='.repeat(70))
        process.exitCode = failed > 0 ? 1 : 0
    } catch (err) {
        console.error('\nAudit aborted with error:', err)
        process.exitCode = 1
    } finally {
        await server.close()
    }
}

runHierarchyAnimationAudit()
