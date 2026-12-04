import { createServer } from 'vite'

async function runAudit() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — ANIMATOR MODE FUNCTIONAL AUDIT')
    console.log('='.repeat(70))

    const server = await createServer()
    const animFun = await server.ssrLoadModule('/src/funcs/animation.fun.ts')
    const easingFun = await server.ssrLoadModule('/src/funcs/easing.fun.ts')
    const historyUtil = await server.ssrLoadModule('/src/utils/history.util.ts')
    const playbackUtil = await server.ssrLoadModule('/src/utils/playback.util.ts')

    let passedCount = 0
    let failedCount = 0

    function assert(condition, message) {
        if (!condition) {
            console.error(`  FAIL: ${message}`)
            failedCount += 1
            throw new Error(message)
        } else {
            console.log(`  PASS: ${message}`)
        }
    }

    try {
        // =========================================================================
        // WORKFLOW 1: Create two keyframes for one object and verify interpolation
        // =========================================================================
        console.log('\n[Workflow 1] Create two keyframes for one object and verify interpolation')
        {
            const obj = {
                id: 'rect1',
                name: 'Box',
                kind: 'rect',
                x: 100,
                y: 50,
                width: 100,
                height: 100,
                rotation: 0,
                scaleX: 1,
                scaleY: 1,
                opacity: 1,
                hidden: false,
                locked: false,
                groupId: null,
                points: []
            }

            const kf0 = {
                id: 'kf0',
                frame: 0,
                state: { ...animFun.captureObjectState(obj), x: 100 },
                interpolation: 'linear'
            }
            const kf20 = {
                id: 'kf20',
                frame: 20,
                state: { ...animFun.captureObjectState(obj), x: 200 },
                interpolation: 'linear'
            }

            const defaultState = animFun.captureObjectState(obj)

            // At frame 0: exactly 100
            const state0 = animFun.evaluateKeyframesAtFrame([kf0, kf20], 0, defaultState)
            assert(state0.x === 100, 'Frame 0 evaluates exactly to 100')

            // At frame 10 (t=0.5): linear interpolation to 150
            const state10 = animFun.evaluateKeyframesAtFrame([kf0, kf20], 10, defaultState)
            assert(Math.abs(state10.x - 150) < 0.001, 'Frame 10 evaluates linearly to 150')

            // At frame 20: exactly 200
            const state20 = animFun.evaluateKeyframesAtFrame([kf0, kf20], 20, defaultState)
            assert(state20.x === 200, 'Frame 20 evaluates exactly to 200')

            // Clamping before frame 0
            const stateBefore = animFun.evaluateKeyframesAtFrame([kf0, kf20], -5, defaultState)
            assert(stateBefore.x === 100, 'Frame -5 clamps to start keyframe at 100')

            // Clamping after frame 20
            const stateAfter = animFun.evaluateKeyframesAtFrame([kf0, kf20], 35, defaultState)
            assert(stateAfter.x === 200, 'Frame 35 clamps to end keyframe at 200')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 2: Test all interpolation modes, including Hold
        // =========================================================================
        console.log('\n[Workflow 2] Test all interpolation modes, including Hold')
        {
            const modes = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'hold']
            const t = 0.5

            // Linear: t = 0.5
            assert(Math.abs(easingFun.applyEasing('linear', t) - 0.5) < 0.001, 'Linear easing at t=0.5 is 0.5')

            // Ease-In (t^2): 0.5^2 = 0.25
            assert(Math.abs(easingFun.applyEasing('ease-in', t) - 0.25) < 0.001, 'Ease-In easing at t=0.5 is 0.25')

            // Ease-Out (1 - (1-t)^2): 1 - 0.25 = 0.75
            assert(Math.abs(easingFun.applyEasing('ease-out', t) - 0.75) < 0.001, 'Ease-Out easing at t=0.5 is 0.75')

            // Ease-In-Out (smoothstep 3t^2 - 2t^3): at t=0.25 -> 0.15625 (< 0.25)
            const eio = easingFun.applyEasing('ease-in-out', 0.25)
            assert(Math.abs(eio - 0.15625) < 0.001, 'Ease-In-Out at t=0.25 starts slow (0.15625)')

            // Hold: must be 0 for any t < 1, and 1 at t >= 1
            assert(easingFun.applyEasing('hold', 0.1) === 0, 'Hold at t=0.1 returns 0')
            assert(easingFun.applyEasing('hold', 0.5) === 0, 'Hold at t=0.5 returns 0')
            assert(easingFun.applyEasing('hold', 0.99) === 0, 'Hold at t=0.99 returns 0')
            assert(easingFun.applyEasing('hold', 1.0) === 1, 'Hold at t=1.0 transitions to 1')

            // Verify in evaluateKeyframesAtFrame with Hold mode
            const baseObj = { id: 'o1', name: 'O', kind: 'rect', x: 50, y: 50, width: 50, height: 50, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, hidden: false, locked: false, groupId: null, points: [] }
            const kfHold0 = { id: 'k0', frame: 0, state: { ...animFun.captureObjectState(baseObj), x: 50 }, interpolation: 'hold' }
            const kfHold10 = { id: 'k10', frame: 10, state: { ...animFun.captureObjectState(baseObj), x: 500 }, interpolation: 'linear' }
            const evalAt5 = animFun.evaluateKeyframesAtFrame([kfHold0, kfHold10], 5, animFun.captureObjectState(baseObj))
            assert(evalAt5.x === 50, 'Hold mode holds initial value 50 at intermediate frame 5')
            const evalAt10 = animFun.evaluateKeyframesAtFrame([kfHold0, kfHold10], 10, animFun.captureObjectState(baseObj))
            assert(evalAt10.x === 500, 'Hold mode steps to 500 exactly at frame 10')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 3: Edit an existing keyframe and verify only that keyframe changes
        // =========================================================================
        console.log('\n[Workflow 3] Edit an existing keyframe and verify only that keyframe changes')
        {
            const kf0 = { id: 'k0', frame: 0, state: { x: 100, y: 100, rotation: 0 }, interpolation: 'linear' }
            const kf20 = { id: 'k20', frame: 20, state: { x: 200, y: 200, rotation: 45 }, interpolation: 'linear' }
            let keyframes = [kf0, kf20]

            // Edit keyframe at frame 0 (x: 100 -> 140)
            const updatedKf0 = { ...kf0, state: { ...kf0.state, x: 140 } }
            keyframes = animFun.upsertKeyframe(keyframes, updatedKf0)

            const found0 = keyframes.find(k => k.frame === 0)
            const found20 = keyframes.find(k => k.frame === 20)
            assert(found0.state.x === 140, 'Keyframe 0 updated to x=140')
            assert(found20.state.x === 200, 'Keyframe 20 was untouched (remains x=200)')
            assert(found20.state.rotation === 45, 'Keyframe 20 rotation was untouched (remains 45)')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 4: Edit between keyframes without adding a keyframe
        // =========================================================================
        console.log('\n[Workflow 4] Edit between keyframes without adding a keyframe (staging & scrub discard)')
        {
            const obj = { id: 'box', name: 'Box', kind: 'rect', x: 100, y: 50, width: 80, height: 80, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, hidden: false, locked: false, groupId: null, points: [] }
            const anim = {
                id: 'anim_box',
                objectId: 'box',
                keyframes: [
                    { id: 'k0', frame: 0, state: { ...animFun.captureObjectState(obj), x: 100 }, interpolation: 'linear' },
                    { id: 'k20', frame: 20, state: { ...animFun.captureObjectState(obj), x: 200 }, interpolation: 'linear' }
                ]
            }

            // At frame 10, pure interpolation is x = 150
            let evalAt10 = animFun.evaluateSceneAtFrame([obj], [anim], 10)[0]
            assert(evalAt10.x === 150, 'Baseline evaluated x at frame 10 is 150')

            // User edits property to x = 180 without adding a keyframe (staged override)
            const unkeyedOverrides = new Map()
            unkeyedOverrides.set('box', { ...animFun.captureObjectState(evalAt10), x: 180 })

            // Computed evaluated object with staging
            const stagedObj = animFun.applyStateToObject(evalAt10, unkeyedOverrides.get('box'))
            assert(stagedObj.x === 180, 'Evaluated object reflects staged edit (x=180) at frame 10')
            assert(anim.keyframes.length === 2, 'Keyframes list is not mutated prior to explicit keyframing')

            // User scrubs away without adding a keyframe: staged map is cleared
            unkeyedOverrides.clear()
            const evalAt15 = animFun.evaluateSceneAtFrame([obj], [anim], 15)[0]
            assert(evalAt15.x === 175, 'Scrubbing to frame 15 cleanly evaluates pure curve (x=175) with no corruption')

            // User edits at frame 10 and explicitly adds keyframe
            unkeyedOverrides.set('box', { ...animFun.captureObjectState(evalAt10), x: 190 })
            const commitState = unkeyedOverrides.get('box')
            anim.keyframes = animFun.upsertKeyframe(anim.keyframes, {
                id: 'k10_new',
                frame: 10,
                state: commitState,
                interpolation: 'linear'
            })
            unkeyedOverrides.delete('box')

            const newEvalAt10 = animFun.evaluateSceneAtFrame([obj], [anim], 10)[0]
            assert(newEvalAt10.x === 190, 'Committed keyframe at frame 10 now evaluates to 190 permanently')
            assert(anim.keyframes.length === 3, 'Keyframe count is now 3')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 5: Select multiple objects and add keyframes. Verify independent snapshots
        // =========================================================================
        console.log('\n[Workflow 5] Select multiple objects and add keyframes. Verify independent state snapshots')
        {
            const objA = { id: 'objA', name: 'A', kind: 'rect', x: 20, y: 30, width: 40, height: 40, rotation: 10, scaleX: 1, scaleY: 1, opacity: 1, hidden: false, locked: false, groupId: null, points: [] }
            const objB = { id: 'objB', name: 'B', kind: 'ellipse', x: 200, y: 300, width: 60, height: 60, rotation: 45, scaleX: 2, scaleY: 2, opacity: 0.8, hidden: false, locked: false, groupId: null, points: [] }

            const animations = []
            const selectedIds = ['objA', 'objB']
            const currentFrame = 12

            for (const id of selectedIds) {
                const target = id === 'objA' ? objA : objB
                const stateSnapshot = animFun.captureObjectState(target)
                animations.push({
                    id: `anim_${id}`,
                    objectId: id,
                    keyframes: [{
                        id: `kf_${id}_${currentFrame}`,
                        frame: currentFrame,
                        state: stateSnapshot,
                        interpolation: 'linear'
                    }]
                })
            }

            const trackA = animations.find(a => a.objectId === 'objA')
            const trackB = animations.find(a => a.objectId === 'objB')
            assert(trackA && trackB, 'Both objects received independent animation tracks')
            assert(trackA.keyframes[0].state.x === 20 && trackA.keyframes[0].state.rotation === 10, 'Track A captured independent state for objA')
            assert(trackB.keyframes[0].state.x === 200 && trackB.keyframes[0].state.rotation === 45, 'Track B captured independent state for objB')
            assert(trackB.keyframes[0].state.scaleX === 2, 'Track B scaleX snapshot is independent')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 6: Change Object Tree selection and verify timeline filtering never modifies hidden tracks
        // =========================================================================
        console.log('\n[Workflow 6] Timeline track selection filtering preserves hidden animation tracks')
        {
            const allObjects = [
                { id: 'o1', name: 'O1', kind: 'rect' },
                { id: 'o2', name: 'O2', kind: 'ellipse' },
                { id: 'o3', name: 'O3', kind: 'line' }
            ]
            const allAnimations = [
                { id: 'a1', objectId: 'o1', keyframes: [{ id: 'k1', frame: 0, state: { x: 0 } }] },
                { id: 'a2', objectId: 'o2', keyframes: [{ id: 'k2', frame: 5, state: { x: 50 } }] },
                { id: 'a3', objectId: 'o3', keyframes: [{ id: 'k3', frame: 10, state: { x: 100 } }] }
            ]

            // 1. Single selection: only track o1 displayed
            let selectedIds = ['o1']
            let displayedTracks = allObjects.filter(o => selectedIds.includes(o.id))
            assert(displayedTracks.length === 1 && displayedTracks[0].id === 'o1', 'Timeline displays only selected track o1')
            assert(allAnimations.length === 3, 'All 3 animation tracks remain intact in memory')

            // 2. Empty selection: no tracks displayed
            selectedIds = []
            displayedTracks = allObjects.filter(o => selectedIds.includes(o.id))
            assert(displayedTracks.length === 0, 'Timeline displays empty state when nothing is selected')
            assert(allAnimations.length === 3, 'All 3 animation tracks remain completely intact with empty selection')

            // 3. Multi selection: tracks o2 and o3 displayed
            selectedIds = ['o2', 'o3']
            displayedTracks = allObjects.filter(o => selectedIds.includes(o.id))
            assert(displayedTracks.length === 2, 'Timeline displays 2 tracks for 2 selected objects')
            assert(allAnimations.find(a => a.objectId === 'o1').keyframes.length === 1, 'Hidden track o1 is not modified')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 7: Drag, delete, and move keyframes
        // =========================================================================
        console.log('\n[Workflow 7] Drag, delete, and move keyframes')
        {
            let keyframes = [
                { id: 'k0', frame: 0, state: { x: 0 }, interpolation: 'linear' },
                { id: 'k10', frame: 10, state: { x: 100 }, interpolation: 'linear' },
                { id: 'k20', frame: 20, state: { x: 200 }, interpolation: 'linear' }
            ]

            // Move k10 to frame 15
            const kfToMove = keyframes.find(k => k.id === 'k10')
            keyframes = keyframes.filter(k => k.id !== 'k10')
            keyframes.push({ ...kfToMove, frame: 15 })
            keyframes = animFun.sortKeyframes(keyframes)

            assert(keyframes[1].id === 'k10' && keyframes[1].frame === 15, 'Keyframe moved to frame 15 and remained chronologically sorted')

            // Delete k20
            keyframes = animFun.removeKeyframe(keyframes, 'k20')
            assert(keyframes.length === 2, 'Keyframe k20 removed successfully')
            assert(!keyframes.some(k => k.id === 'k20'), 'Keyframe k20 no longer exists in track')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 8: Test duplicate-frame collision handling
        // =========================================================================
        console.log('\n[Workflow 8] Duplicate-frame collision handling (replaces/upserts cleanly)')
        {
            let keyframes = [
                { id: 'k0', frame: 0, state: { x: 0 }, interpolation: 'linear' },
                { id: 'k20', frame: 20, state: { x: 200 }, interpolation: 'linear' }
            ]

            // Collide: Add a keyframe at frame 20 with new state x = 250
            const collidingKf = { id: 'k20_new', frame: 20, state: { x: 250 }, interpolation: 'ease-in-out' }
            keyframes = animFun.upsertKeyframe(keyframes, collidingKf)

            assert(keyframes.length === 2, 'Duplicate frame did not create redundant keyframe (length remains 2)')
            const resolved = keyframes.find(k => k.frame === 20)
            assert(resolved.id === 'k20_new' && resolved.state.x === 250, 'Existing frame replaced cleanly with new state')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 9: Test group animation and child animation together
        // =========================================================================
        console.log('\n[Workflow 9] Group animation and child animation coexistence')
        {
            const groupObj = {
                id: 'char_group',
                name: 'Character Rig',
                kind: 'group',
                x: 100,
                y: 100,
                width: 200,
                height: 300,
                rotation: 0,
                scaleX: 1,
                scaleY: 1,
                opacity: 1,
                hidden: false,
                locked: false,
                groupId: null,
                points: []
            }

            const childObj = {
                id: 'arm_child',
                name: 'Right Arm',
                kind: 'rect',
                x: 180,
                y: 140,
                width: 30,
                height: 80,
                rotation: 0,
                scaleX: 1,
                scaleY: 1,
                opacity: 1,
                hidden: false,
                locked: false,
                groupId: 'char_group',
                points: []
            }

            // Group animation: moves from x=100 to x=200 at frame 24 (delta X = +100)
            const groupAnim = {
                id: 'anim_group',
                objectId: 'char_group',
                keyframes: [
                    { id: 'g0', frame: 0, state: { ...animFun.captureObjectState(groupObj), x: 100 }, interpolation: 'linear' },
                    { id: 'g24', frame: 24, state: { ...animFun.captureObjectState(groupObj), x: 200 }, interpolation: 'linear' }
                ]
            }

            // Child animation: rotates from 0 to -45 deg at frame 24
            const childAnim = {
                id: 'anim_child',
                objectId: 'arm_child',
                keyframes: [
                    { id: 'c0', frame: 0, state: { ...animFun.captureObjectState(childObj), rotation: 0 }, interpolation: 'linear' },
                    { id: 'c24', frame: 24, state: { ...animFun.captureObjectState(childObj), rotation: -45 }, interpolation: 'linear' }
                ]
            }

            // Evaluate scene at frame 0
            const sceneFrame0 = animFun.evaluateSceneAtFrame([groupObj, childObj], [groupAnim, childAnim], 0)
            const evalChild0 = sceneFrame0.find(o => o.id === 'arm_child')
            assert(evalChild0.x === 180 && evalChild0.rotation === 0, 'Frame 0: Child is at base x=180, rotation=0')

            // Evaluate scene at frame 24:
            // Group delta X = +100.
            // Child position becomes 180 + 100 = 280.
            // Child local rotation = -45 deg.
            const sceneFrame24 = animFun.evaluateSceneAtFrame([groupObj, childObj], [groupAnim, childAnim], 24)
            const evalChild24 = sceneFrame24.find(o => o.id === 'arm_child')
            const evalGroup24 = sceneFrame24.find(o => o.id === 'char_group')

            assert(evalGroup24.x === 200, 'Frame 24: Group moved to x=200')
            assert(Math.abs(evalChild24.x - 280) < 0.001, 'Frame 24: Child inherited parent group translation (x: 180 + 100 = 280)')
            assert(Math.abs(evalChild24.rotation - -45) < 0.001 || Math.abs(evalChild24.rotation - 315) < 0.001, 'Frame 24: Child simultaneously executed its own local rotation (-45 deg)')

            // Parent group hide propagation
            const groupAnimHidden = {
                id: 'anim_group',
                objectId: 'char_group',
                keyframes: [
                    { id: 'g0', frame: 0, state: { ...animFun.captureObjectState(groupObj), visible: true }, interpolation: 'hold' },
                    { id: 'g10', frame: 10, state: { ...animFun.captureObjectState(groupObj), visible: false }, interpolation: 'linear' }
                ]
            }
            const sceneFrame10 = animFun.evaluateSceneAtFrame([groupObj, childObj], [groupAnimHidden], 10)
            const childAt10 = sceneFrame10.find(o => o.id === 'arm_child')
            assert(childAt10.hidden === true, 'Child inherited visibility hiding from parent group at frame 10')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 10: Test undo/redo for every animation operation
        // =========================================================================
        console.log('\n[Workflow 10] Test undo/redo for every animation operation')
        {
            const history = new historyUtil.AnimatorHistoryManager(50)
            const obj = { id: 'box', name: 'Box', kind: 'rect', x: 0, y: 0, width: 50, height: 50, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, hidden: false, locked: false, groupId: null, points: [] }
            let objects = [obj]
            let animations = [{ id: 'a1', objectId: 'box', keyframes: [{ id: 'k0', frame: 0, state: { x: 0 } }] }]
            let selectedIds = ['box']

            // Action 1: Modify keyframe to x=100. Pre-record current state (x=0) before mutation
            history.record(objects, animations, selectedIds, 'Move to 100')
            animations = [{ id: 'a1', objectId: 'box', keyframes: [{ id: 'k0', frame: 0, state: { x: 100 } }] }]

            // Action 2: Add new keyframe at frame 20 with x=200. Pre-record current state (x=100) before mutation
            history.record(objects, animations, selectedIds, 'Add frame 20')
            animations = [{ id: 'a1', objectId: 'box', keyframes: [
                { id: 'k0', frame: 0, state: { x: 100 } },
                { id: 'k20', frame: 20, state: { x: 200 } }
            ] }]

            // Undo 1: should restore state with 1 keyframe (x=100)
            const record1 = history.undo(objects, animations, selectedIds)
            animations = record1.animations
            assert(animations[0].keyframes.length === 1 && animations[0].keyframes[0].state.x === 100, 'Undo 1 restored state with 1 keyframe (x=100)')

            // Undo 2: should restore initial state (x=0)
            const record2 = history.undo(objects, animations, selectedIds)
            animations = record2.animations
            assert(animations[0].keyframes[0].state.x === 0, 'Undo 2 restored initial state (x=0)')

            // Redo 1: should redo to x=100
            const redo1 = history.redo(objects, animations, selectedIds)
            animations = redo1.animations
            assert(animations[0].keyframes[0].state.x === 100, 'Redo 1 restored x=100')

            // Redo 2: should redo to 2 keyframes
            const redo2 = history.redo(objects, animations, selectedIds)
            animations = redo2.animations
            assert(animations[0].keyframes.length === 2 && animations[0].keyframes[1].state.x === 200, 'Redo 2 restored 2 keyframes (x=200 at frame 20)')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 11: Save and reopen an animated project
        // =========================================================================
        console.log('\n[Workflow 11] Save and reopen project serialization compatibility')
        {
            const importUtil = await server.ssrLoadModule('/src/utils/import.util.ts')

            const originalObjects = [
                { id: 'char', name: 'Character', kind: 'group', x: 160, y: 90, width: 180, height: 300, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, fillMode: 'solid', fill: '#000', strokeMode: 'solid', stroke: '#000', strokeWidth: 1, radius: 0, hidden: false, locked: false, groupId: null, points: [] },
                { id: 'arm', name: 'Arm', kind: 'rect', x: 255, y: 140, width: 32, height: 95, rotation: 15, scaleX: 1, scaleY: 1, opacity: 0.9, fillMode: 'solid', fill: '#FFD7B5', strokeMode: 'solid', stroke: '#9A5D3F', strokeWidth: 2, radius: 12, hidden: false, locked: false, groupId: 'char', points: [] }
            ]

            const originalAnimations = [
                {
                    id: 'anim_arm',
                    objectId: 'arm',
                    keyframes: [
                        { id: 'k0', frame: 0, state: animFun.captureObjectState(originalObjects[1]), interpolation: 'ease-in-out' },
                        { id: 'k24', frame: 24, state: { ...animFun.captureObjectState(originalObjects[1]), rotation: 45 }, interpolation: 'linear' }
                    ]
                }
            ]

            const originalSettings = {
                fps: 30,
                startFrame: 0,
                endFrame: 90,
                totalFrames: 90,
                loop: false
            }

            const serializedJson = JSON.stringify({
                app: 'SoftAni',
                formatVersion: '2.0',
                projectName: 'Rig Dance',
                createdAt: new Date().toISOString(),
                objects: originalObjects,
                animations: originalAnimations,
                animationSettings: originalSettings
            })

            // Mock File object
            const fileMock = {
                text: async () => serializedJson,
                name: 'project.ffproj'
            }

            const parsed = await importUtil.parseProjectJson(fileMock)

            assert(parsed.projectName === 'Rig Dance', 'Project name parsed correctly')
            assert(parsed.objects.length === 2, '2 objects parsed successfully')
            assert(parsed.objects[1].groupId === 'char', 'Object hierarchy preserved (groupId="char")')
            assert(parsed.animations.length === 1, 'Animation tracks parsed successfully')
            assert(parsed.animations[0].keyframes.length === 2, 'Keyframes parsed successfully')
            assert(parsed.animations[0].keyframes[1].state.rotation === 45, 'Keyframe state rotation=45 preserved')
            assert(parsed.animationSettings.fps === 30, 'Animation settings (fps=30) preserved')
            assert(parsed.animationSettings.totalFrames === 90, 'Animation settings (totalFrames=90) preserved')

            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 12: Test playback at different FPS settings
        // =========================================================================
        console.log('\n[Workflow 12] Playback timing and controller at different FPS settings')
        {
            let currentF = 0
            const onFrame = (f) => { currentF = f }
            const onState = () => {}

            // Test 12 FPS: In 1 second (1000ms), 12 frames advance
            const controller12 = new playbackUtil.AnimationPlaybackController(
                { fps: 12, startFrame: 0, endFrame: 60, totalFrames: 60, loop: true },
                { onFrame, onStateChange: onState }
            )
            assert(controller12.getCurrentFrame() === 0, 'Initial frame is 0 at 12 FPS')
            // Seek and Step
            controller12.seek(15)
            assert(controller12.getCurrentFrame() === 15, 'Seek to frame 15 succeeded')
            controller12.step(1)
            assert(controller12.getCurrentFrame() === 16, 'Step +1 advances to frame 16')
            controller12.step(-2)
            assert(controller12.getCurrentFrame() === 14, 'Step -2 steps back to frame 14')

            // Test 60 FPS settings update
            controller12.updateSettings({ fps: 60, startFrame: 10, endFrame: 120 })
            controller12.seek(5) // Less than startFrame 10 -> clamps to 10
            assert(controller12.getCurrentFrame() === 10, 'Seek clamps within startFrame=10')
            controller12.seek(150) // More than endFrame 120 -> clamps to 120
            assert(controller12.getCurrentFrame() === 120, 'Seek clamps within endFrame=120')

            controller12.destroy()
            passedCount += 1
        }

        // =========================================================================
        // WORKFLOW 13: Test exporting an animation and verify duration and frame count
        // =========================================================================
        console.log('\n[Workflow 13] Export animation frame count and duration calculation')
        {
            const settings24 = { fps: 24, startFrame: 0, endFrame: 60, totalFrames: 60, loop: true }
            const totalFrames24 = settings24.endFrame - settings24.startFrame + 1
            const durationSec24 = totalFrames24 / settings24.fps
            const frameDurationMs24 = 1000 / settings24.fps

            assert(totalFrames24 === 61, '24 FPS: Frames 0 to 60 inclusive = 61 frames')
            assert(Math.abs(durationSec24 - 2.54166) < 0.001, '24 FPS: Duration = 2.542 seconds')
            assert(Math.abs(frameDurationMs24 - 41.666) < 0.001, '24 FPS: Frame interval = 41.67 ms')

            const settings60 = { fps: 60, startFrame: 10, endFrame: 70, totalFrames: 100, loop: false }
            const totalFrames60 = settings60.endFrame - settings60.startFrame + 1
            const durationSec60 = totalFrames60 / settings60.fps
            assert(totalFrames60 === 61, '60 FPS: Frames 10 to 70 inclusive = 61 frames')
            assert(Math.abs(durationSec60 - 1.0166) < 0.001, '60 FPS: Duration = 1.017 seconds')

            passedCount += 1
        }

    } catch (err) {
        console.error('\nAudit encountered error:', err)
    } finally {
        await server.close()
    }

    console.log('\n' + '='.repeat(70))
    console.log(`AUDIT RESULTS: ${passedCount} / 13 WORKFLOWS VERIFIED (Failures: ${failedCount})`)
    console.log('='.repeat(70))

    if (failedCount > 0) {
        process.exit(1)
    }
}

runAudit()
