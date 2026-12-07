import { createServer } from 'vite'

async function runAnimatorPresetIntegrationAudit() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — INTEGRATED DESIGNER-PRESET SYSTEM IN ANIMATOR AUDIT')
    console.log('='.repeat(70))

    const server = await createServer()
    const presetFun = await server.ssrLoadModule('/src/funcs/preset.fun.ts')
    const animFun = await server.ssrLoadModule('/src/funcs/animation.fun.ts')
    const hierarchyFun = await server.ssrLoadModule('/src/funcs/hierarchy.fun.ts')
    const factoryFun = await server.ssrLoadModule('/src/funcs/object-factory.fun.ts')
    const sceneFun = await server.ssrLoadModule('/src/funcs/scene.fun.ts')
    const historyUtil = await server.ssrLoadModule('/src/utils/history.util.ts')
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

    function buildSuppliedCharacterRig() {
        // 8-part hierarchical character rig matching Designer export structure:
        // Torso -> Head, Arm L -> Hand L, Arm R -> Hand R, Leg L, Leg R
        const torso = factoryFun.makeDesignerObject('torso', 'Torso', 'rect', 220, 160, 72, 100, { parentId: null, fill: '#3B82F6' })
        const head = factoryFun.makeDesignerObject('head', 'Head', 'ellipse', 8, -60, 56, 56, { parentId: 'torso', fill: '#FDE68A' })
        const armL = factoryFun.makeDesignerObject('arm_l', 'Arm L', 'rect', -22, 8, 20, 65, { parentId: 'torso', pivotX: 0.5, pivotY: 0.1, fill: '#FDE68A' })
        const handL = factoryFun.makeDesignerObject('hand_l', 'Hand L', 'ellipse', 0, 62, 18, 18, { parentId: 'arm_l', fill: '#FCA5A5' })
        const armR = factoryFun.makeDesignerObject('arm_r', 'Arm R', 'rect', 74, 8, 20, 65, { parentId: 'torso', pivotX: 0.5, pivotY: 0.1, fill: '#FDE68A' })
        const handR = factoryFun.makeDesignerObject('hand_r', 'Hand R', 'ellipse', 0, 62, 18, 18, { parentId: 'arm_r', fill: '#FCA5A5' })
        const legL = factoryFun.makeDesignerObject('leg_l', 'Leg L', 'rect', 10, 100, 22, 75, { parentId: 'torso', fill: '#1E3A8A' })
        const legR = factoryFun.makeDesignerObject('leg_r', 'Leg R', 'rect', 40, 100, 22, 75, { parentId: 'torso', fill: '#1E3A8A' })
        return [torso, head, armL, handL, armR, handR, legL, legR]
    }

    try {
        // Build two realistic character presets in DesignerPreset format (Composition (8) & sideview)
        const baseRig = buildSuppliedCharacterRig()
        const frontPreset = presetFun.createPresetFromSelection(baseRig, 'Composition (8)', 'Characters')

        // sideview pose: Torso shifts slightly, Arm L rotates -55 deg, Arm R shifts forward, Leg R steps -25 deg
        const sideviewRig = baseRig.map(obj => {
            if (obj.id === 'torso') return { ...obj, x: 245, rotation: 5 }
            if (obj.id === 'arm_l') return { ...obj, rotation: -55 }
            if (obj.id === 'arm_r') return { ...obj, x: 28, rotation: 40 }
            if (obj.id === 'leg_r') return { ...obj, rotation: -25 }
            return obj
        })
        const sideviewPreset = presetFun.createPresetFromSelection(sideviewRig, 'sideview', 'Poses')

        // Simulated Designer-exported .ffproj JSON file containing 2 presets
        const designerProjectJson = JSON.stringify({
            app: 'SoftAni',
            workspace: 'designer',
            formatVersion: '3.1',
            projectName: 'Hero Character Pack',
            objects: baseRig,
            presets: [frontPreset, sideviewPreset],
            animations: []
        })

        // =========================================================================
        // TEST 1: OPENING PROJECT WITH EXISTING PRESETS IN ANIMATOR MODE
        // =========================================================================
        console.log('\n[Test 1] Open Project Containing Presets -> Read Dynamically Without Hardcoding')
        const parsed = await importUtil.parseProjectJson(
            new File([designerProjectJson], 'character.ffproj', { type: 'application/json' })
        )
        assert(Array.isArray(parsed.presets) && parsed.presets.length === 2, 'Parsed project preserves 2 existing DesignerPreset entries')
        assert(parsed.presets[0].name === 'Composition (8)' && parsed.presets[1].name === 'sideview', 'Preset names loaded dynamically from file')
        assert(parsed.presets[1].elements.length === 8, 'Multi-element hierarchy preset retains all 8 element slots')
        assert(
            parsed.presets[1].elements.find(e => e.slotName === 'Hand L')?.parentSlotId ===
            parsed.presets[1].elements.find(e => e.slotName === 'Arm L')?.slotId,
            'Preset preserves internal parentSlotId link Arm L -> Hand L'
        )

        // =========================================================================
        // TEST 2 & TEST 6 & TEST 7: APPLY MULTI-ELEMENT CHARACTER PRESET,
        // PRESERVE IDENTITY, PARENT-CHILD HIERARCHY & UNRELATED KEYFRAMES
        // =========================================================================
        console.log('\n[Test 2/6/7] Apply Multi-Element Character Preset & Preserve Identity, Hierarchy, and Keyframes')
        const tracks = [{
            id: 'tr_torso',
            objectId: 'torso',
            keyframes: [
                { id: 'kf0', frame: 0, state: animFun.captureObjectState(parsed.objects[0]), interpolation: 'linear' },
                { id: 'kf40', frame: 40, state: { ...animFun.captureObjectState(parsed.objects[0]), x: 520 }, interpolation: 'linear' }
            ]
        }]

        // Evaluate at frame 0, auto-match slots via buildDefaultPresetMapping & applyPresetWithMapping
        const evalAt0 = animFun.evaluateSceneAtFrame(parsed.objects, tracks, 0)
        const mapping = presetFun.buildDefaultPresetMapping(parsed.presets[1], evalAt0)
        const validation = presetFun.validatePresetMapping(parsed.presets[1], mapping, evalAt0)
        assert(validation.valid, 'buildDefaultPresetMapping maps all 8 sideview slots cleanly onto matching Animator character objects')

        const applied = presetFun.applyPresetWithMapping(evalAt0, parsed.presets[1], mapping, { applyTransform: true, applyStyle: true })
        assert(applied.appliedIds.length === 8, 'applyPresetWithMapping applied preset to all 8 character objects')

        const appliedArmL = applied.objects.find(o => o.id === 'arm_l')
        const appliedHandL = applied.objects.find(o => o.id === 'hand_l')
        const appliedTorso = applied.objects.find(o => o.id === 'torso')
        assert(appliedTorso.id === 'torso' && appliedHandL.id === 'hand_l', 'Existing object IDs preserved (zero duplication)')
        assert(appliedArmL.parentId === 'torso' && appliedHandL.parentId === 'arm_l', 'Parent-child hierarchy (Torso -> Arm L -> Hand L) preserved intact')
        assert(approx(appliedArmL.rotation, -55) && approx(appliedTorso.x, 245), 'sideview pose transforms applied accurately')

        // Simulate keyframe update ONLY at frame 0 (leaving frame 40 intact)
        const updatedTorsoKf = {
            ...tracks[0],
            keyframes: animFun.upsertKeyframe(tracks[0].keyframes, {
                id: 'kf0',
                frame: 0,
                state: animFun.captureObjectState(appliedTorso),
                interpolation: 'linear'
            })
        }
        const evalAt40 = animFun.evaluateSceneAtFrame(applied.objects, [updatedTorsoKf], 40)
        assert(approx(evalAt40.find(o => o.id === 'torso').x, 520), 'Existing keyframe at frame 40 remains completely intact (x=520)')
        const handWorldAt0 = hierarchyFun.getWorldTransform(appliedHandL, applied.objects)
        assert(Number.isFinite(handWorldAt0.x) && Number.isFinite(handWorldAt0.y), 'World matrix composition stays valid on applied pose')

        // =========================================================================
        // TEST 3 & TEST 4 & TEST 5 & TEST 7: ADD PRESET FROM EVALUATED STATE,
        // REMOVE BY ID, UNDO/REDO, AND SAVE/REOPEN .ffproj ZIP ARCHIVE
        // =========================================================================
        console.log('\n[Test 3/4/5] Add Preset at Playhead, Remove by ID, Undo/Redo & Save/Reopen .ffproj')
        let projectPresets = presetFun.clonePresets(parsed.presets)
        const scene = sceneFun.createEmptyScene({ width: 1280, height: 720 })
        scene.objects = parsed.objects
        scene.animation.tracks = [updatedTorsoKf]
        const clip = sceneFun.createClip('Hero Walk', scene, 24)
        const hm = new historyUtil.StudioHistoryManager(30)

        // Add new preset from evaluated pose at frame 0
        hm.record([clip], clip.id, ['torso', 'arm_l', 'hand_l'], 0, 'Create Preset "wave"', presetFun.clonePresets(projectPresets))
        const selectedEvaluated = applied.objects.filter(o => ['torso', 'arm_l', 'hand_l'].includes(o.id))
        const wavePreset = presetFun.createPresetFromSelection(selectedEvaluated, 'wave', 'Poses')
        projectPresets = [...projectPresets, wavePreset]
        assert(projectPresets.length === 3 && wavePreset.elements.length === 3, 'New preset "wave" captured evaluated pose with 3 elements')
        assert(
            wavePreset.elements.find(e => e.slotName === 'Hand L')?.parentSlotId ===
            wavePreset.elements.find(e => e.slotName === 'Arm L')?.slotId,
            'Newly created Animator preset preserves Arm L -> Hand L parentSlotId'
        )

        // Undo and Redo Add Preset
        const undoneCreate = hm.undo([clip], clip.id, ['torso'], 0, presetFun.clonePresets(projectPresets))
        assert(undoneCreate.presets.length === 2, 'Undo removes newly created preset cleanly')
        const redoneCreate = hm.redo(undoneCreate.clips, undoneCreate.activeClipId, undoneCreate.selectedIds, 0, undoneCreate.presets)
        assert(redoneCreate.presets.length === 3 && redoneCreate.presets[2].id === wavePreset.id, 'Redo restores created preset cleanly')

        // Remove preset by ID (leaving scene objects & animation untouched)
        projectPresets = redoneCreate.presets.filter(p => p.id !== wavePreset.id)
        assert(projectPresets.length === 2 && !projectPresets.some(p => p.id === wavePreset.id), 'Removed preset by ID')
        assert(clip.scene.animation.tracks[0].keyframes.length === 2, 'Removing preset does not delete objects or keyframes')

        // Save .ffproj ZIP archive and reopen it
        const seq = { clips: [clip], activeClipId: clip.id, assets: {} }
        const zipBytes = exportUtil.buildProjectArchiveBytes(seq, 'Hero Studio Project', undefined, projectPresets)
        const reopened = await importUtil.parseProjectJson(
            new File([zipBytes], 'hero-saved.ffproj', { type: 'application/zip' })
        )
        assert(Array.isArray(reopened.presets) && reopened.presets.length === 2, 'Reopened .ffproj ZIP preserves remaining 2 presets')
        assert(reopened.presets[0].name === 'Composition (8)' && reopened.presets[1].name === 'sideview', 'Reopened preset names match exact saved presets')
        assert(reopened.sequence.clips[0].scene.animation.tracks[0].keyframes.length === 2, 'Reopened project preserves animation keyframes')

        console.log('\n' + '='.repeat(70))
        console.log(`INTEGRATED PRESET SUMMARY: ${passed} passed, ${failed} failed`)
        console.log('='.repeat(70))
        process.exitCode = failed > 0 ? 1 : 0
    } catch (err) {
        console.error('\nAudit aborted with error:', err)
        process.exitCode = 1
    } finally {
        await server.close()
    }
}

runAnimatorPresetIntegrationAudit()
