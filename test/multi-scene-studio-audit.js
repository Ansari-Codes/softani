import { createServer } from 'vite'

async function runStudioAudit() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — MULTI-SCENE STUDIO AUDIT')
    console.log('='.repeat(70))

    const server = await createServer()
    const factoryFun = await server.ssrLoadModule('/src/funcs/object-factory.fun.ts')
    const sceneFun = await server.ssrLoadModule('/src/funcs/scene.fun.ts')
    const animFun = await server.ssrLoadModule('/src/funcs/animation.fun.ts')
    const geomFun = await server.ssrLoadModule('/src/funcs/geometry.fun.ts')
    const historyUtil = await server.ssrLoadModule('/src/utils/history.util.ts')
    const exportUtil = await server.ssrLoadModule('/src/utils/export.util.ts')
    const importUtil = await server.ssrLoadModule('/src/utils/import.util.ts')
    const zipUtil = await server.ssrLoadModule('/src/utils/zip.util.ts')

    let passed = 0
    let failed = 0

    function assert(condition, message) {
        if (!condition) {
            console.error(`  FAIL: ${message}`)
            failed += 1
            throw new Error(message)
        } else {
            console.log(`  PASS: ${message}`)
        }
    }

    try {
        // =========================================================================
        // 1. MULTI-CLIP SEQUENCE CREATION & SCENE ISOLATION
        // =========================================================================
        console.log('\n[Test 1] Multi-clip sequence initialization and scene isolation')
        {
            const seq = sceneFun.createDefaultSequence()
            assert(seq.clips.length === 1, 'Initial sequence contains 1 clip')
            assert(seq.activeClipId === seq.clips[0].id, 'Active clip ID points to first clip')

            const scene2 = sceneFun.createEmptyScene({ width: 1280, height: 720 })
            const clip2 = sceneFun.createClip('Scene 2', scene2, 30)
            seq.clips.push(clip2)

            const rect = factoryFun.createObjectFromAddKind('rect', { x: 400, y: 300 })
            seq.clips[0].scene.objects.push(rect)

            assert(seq.clips[0].scene.objects.some(o => o.id === rect.id), 'Object exists in Clip 1')
            assert(!seq.clips[1].scene.objects.some(o => o.id === rect.id), 'Object does not leak into Clip 2')
            assert(seq.clips[1].scene.width === 1280 && seq.clips[1].fps === 30, 'Clip 2 has independent dimensions and FPS')
            passed += 1
        }

        // =========================================================================
        // 2. OBJECT CREATION PIPELINE FOR ALL SUPPORTED KINDS
        // =========================================================================
        console.log('\n[Test 2] Object creation factory covers all supported shapes, paths, and text')
        {
            const kinds = ['rect', 'rounded-rect', 'ellipse', 'triangle', 'polygon', 'star', 'line', 'curve', 'pen', 'freeform', 'text']
            const ids = new Set()
            for (const kind of kinds) {
                const obj = factoryFun.createObjectFromAddKind(kind, { x: 300, y: 200 }, 6)
                assert(typeof obj.id === 'string' && obj.id.length > 0, `Created ${kind} with valid ID`)
                assert(!ids.has(obj.id), `Unique ID generated for ${kind}`)
                ids.add(obj.id)
                assert(obj.width > 0 && obj.height > 0, `${kind} has valid non-zero dimensions`)
                if (kind === 'rounded-rect') {
                    assert(obj.kind === 'rect' && obj.radius > 0, 'rounded-rect produces rect with radius > 0')
                }
                if (kind === 'text') {
                    assert(obj.kind === 'text' && Boolean(obj.text), 'text object has non-empty default text')
                }
                if (['triangle', 'polygon', 'star', 'line', 'curve', 'pen', 'freeform'].includes(kind)) {
                    assert(Array.isArray(obj.anchors) && obj.anchors.length >= 2, `${kind} has valid PathAnchors`)
                }
            }
            passed += 1
        }

        // =========================================================================
        // 3. CLIP DUPLICATION WITH NESTED GROUPS, KEYFRAMES & CAMERA
        // =========================================================================
        console.log('\n[Test 3] Independent clip duplication (nested groups, tracks, keyframes, camera)')
        {
            const outerGroup = factoryFun.makeDesignerObject('grp_outer', 'Outer', 'group', 100, 100, 200, 200)
            const innerGroup = factoryFun.makeDesignerObject('grp_inner', 'Inner', 'group', 110, 110, 100, 100, {
                groupId: outerGroup.id,
                relativeTo: outerGroup.id
            })
            const childRect = factoryFun.makeDesignerObject('rect_child', 'Arm', 'rect', 120, 120, 40, 80, {
                groupId: innerGroup.id,
                relativeTo: innerGroup.id
            })

            const scene = sceneFun.createEmptyScene({
                width: 1920,
                height: 1080,
                background: { type: 'image', imageAssetId: 'bg_1', opacity: 0.75, fit: 'cover' },
                objects: [outerGroup, innerGroup, childRect],
                tracks: [
                    {
                        id: 'anim_child',
                        objectId: childRect.id,
                        keyframes: [
                            { id: 'k0', frame: 0, state: { ...animFun.captureObjectState(childRect), rotation: 0 }, interpolation: 'linear' },
                            { id: 'k24', frame: 24, state: { ...animFun.captureObjectState(childRect), rotation: 90 }, interpolation: 'ease-out' }
                        ]
                    }
                ],
                camera: { x: 40, y: -20, zoom: 1.5, rotation: 5 },
                cameraKeyframes: [
                    { id: 'ck0', frame: 0, state: { x: 40, y: -20, zoom: 1.5, rotation: 5 }, interpolation: 'linear' }
                ]
            })

            const clip = sceneFun.createClip('Hero Shot', scene, 24)
            const dup = sceneFun.duplicateClipIndependent(clip, [clip.name])

            assert(dup.id !== clip.id, 'Duplicate clip has new unique ID')
            assert(dup.scene.id !== clip.scene.id, 'Duplicate scene has new unique ID')
            assert(dup.name === 'Hero Shot Copy', 'Duplicate clip has Copy suffix')
            assert(dup.scene.width === 1920 && dup.scene.height === 1080, 'Dimensions preserved')
            assert(dup.scene.background.imageAssetId === 'bg_1' && dup.scene.background.opacity === 0.75, 'Background preserved')

            const dupOuter = dup.scene.objects.find(o => o.name === 'Outer')
            const dupInner = dup.scene.objects.find(o => o.name === 'Inner')
            const dupChild = dup.scene.objects.find(o => o.name === 'Arm')

            assert(dupOuter.id !== outerGroup.id && dupInner.id !== innerGroup.id && dupChild.id !== childRect.id, 'All duplicated objects received fresh IDs')
            assert(dupInner.groupId === dupOuter.id && dupInner.relativeTo === dupOuter.id, 'Nested group parent reference remapped to new Outer ID')
            assert(dupChild.groupId === dupInner.id && dupChild.relativeTo === dupInner.id, 'Child groupId and relativeTo remapped to new Inner ID')

            const dupTrack = dup.scene.animation.tracks[0]
            assert(dupTrack.id !== 'anim_child' && dupTrack.objectId === dupChild.id, 'Track remapped to duplicated child ID')
            assert(dupTrack.keyframes[0].id !== 'k0' && dupTrack.keyframes[1].state.rotation === 90, 'Keyframes copied with new IDs')
            assert(dup.scene.animation.cameraKeyframes[0].id !== 'ck0' && dup.scene.camera.zoom === 1.5, 'Camera & camera keyframes copied independently')

            // Mutate duplicate and confirm original stays untouched
            dupChild.x = 999
            dupTrack.keyframes[1].state.rotation = -180
            dup.scene.camera.zoom = 3
            assert(childRect.x === 120, 'Mutating duplicate object did not mutate original')
            assert(clip.scene.animation.tracks[0].keyframes[1].state.rotation === 90, 'Mutating duplicate keyframe did not mutate original')
            assert(clip.scene.camera.zoom === 1.5, 'Mutating duplicate camera did not mutate original')

            // Verify recursive nested group bounds
            const nestedBounds = geomFun.computeBounds(dupOuter, dup.scene.objects)
            assert(nestedBounds.x === 999 && nestedBounds.width === 40, 'Recursive computeBounds resolves nested group members')

            passed += 1
        }

        // =========================================================================
        // 4. CAMERA INTERPOLATION & SEQUENCE TIMING BOUNDARIES
        // =========================================================================
        console.log('\n[Test 4] Camera interpolation and multi-clip sequence boundary evaluation')
        {
            const camKfs = [
                { id: 'ck0', frame: 0, state: { x: 0, y: 0, zoom: 1, rotation: 0 }, interpolation: 'linear' },
                { id: 'ck10', frame: 10, state: { x: 100, y: 50, zoom: 2, rotation: 90 }, interpolation: 'hold' },
                { id: 'ck20', frame: 20, state: { x: 300, y: 50, zoom: 2, rotation: 180 }, interpolation: 'linear' }
            ]
            const camMid = sceneFun.evaluateCameraAtFrame({ x: 0, y: 0, zoom: 1, rotation: 0 }, camKfs, 5)
            assert(Math.abs(camMid.x - 50) < 0.001 && Math.abs(camMid.zoom - 1.5) < 0.001, 'Camera interpolates linearly at frame 5')

            const camHold = sceneFun.evaluateCameraAtFrame({ x: 0, y: 0, zoom: 1, rotation: 0 }, camKfs, 15)
            assert(camHold.x === 100 && camHold.rotation === 90, 'Camera hold mode preserves keyframe 10 until frame 20')

            // Sequence timing with 3 clips: Clip1(0..23 @24fps = 1s), Clip2(0..47 @24fps = 2s), Clip3(10..33 @24fps = 1s)
            const c1 = sceneFun.createClip('C1', sceneFun.createEmptyScene({ startFrame: 0, endFrame: 23 }), 24)
            const c2 = sceneFun.createClip('C2', sceneFun.createEmptyScene({ startFrame: 0, endFrame: 47 }), 24)
            const c3 = sceneFun.createClip('C3', sceneFun.createEmptyScene({ startFrame: 10, endFrame: 33 }), 24)
            const timing = sceneFun.computeSequenceTiming([c1, c2, c3])

            assert(timing.totalFrames === 24 + 48 + 24, 'Total sequence frames equals sum of inclusive clip durations (96)')
            assert(Math.abs(timing.totalDurationSec - 4.0) < 0.001, 'Total sequence duration equals 4.0s')

            const atEndOfC1 = sceneFun.resolveSequenceAtTime([c1, c2, c3], 0.999)
            assert(atEndOfC1.clip.id === c1.id && atEndOfC1.localFrame === 23, 'End of Clip 1 stays on Clip 1 last frame (23)')

            const atStartOfC2 = sceneFun.resolveSequenceAtTime([c1, c2, c3], 1.0)
            assert(atStartOfC2.clip.id === c2.id && atStartOfC2.localFrame === 0, 'Exact boundary 1.0s transitions cleanly to Clip 2 frame 0')

            const atStartOfC3 = sceneFun.resolveSequenceAtTime([c1, c2, c3], 3.0)
            assert(atStartOfC3.clip.id === c3.id && atStartOfC3.localFrame === 10, 'Exact boundary 3.0s transitions cleanly to Clip 3 startFrame (10)')

            passed += 1
        }

        // =========================================================================
        // 5. UNDO / REDO ACROSS CLIP OPERATIONS & SCENE SWITCHING
        // =========================================================================
        console.log('\n[Test 5] StudioHistoryManager undo/redo across scene switches and clip reorders')
        {
            const history = new historyUtil.StudioHistoryManager(50)
            const c1 = sceneFun.createClip('One', sceneFun.createEmptyScene(), 24)
            const c2 = sceneFun.createClip('Two', sceneFun.createEmptyScene(), 24)
            let clips = [c1, c2]
            let activeId = c1.id
            let selected = []
            let frame = 0

            // Edit in Clip 1
            history.record(clips, activeId, selected, frame, 'Add box to Clip 1')
            const box = factoryFun.createObjectFromAddKind('rect', { x: 100, y: 100 })
            clips = clips.map(c => c.id === c1.id ? { ...c, scene: { ...c.scene, objects: [box] } } : c)

            // Switch to Clip 2 and reorder
            activeId = c2.id
            history.record(clips, activeId, selected, frame, 'Reorder clips')
            clips = [c2, c1]

            // Undo Reorder
            const u1 = history.undo(clips, activeId, selected, frame)
            clips = u1.clips
            activeId = u1.activeClipId
            assert(clips[0].id === c1.id && clips[1].id === c2.id, 'Undo restored clip order [One, Two]')
            assert(clips.find(c => c.id === c1.id).scene.objects.length === 1, 'Clip 1 object preserved after undo of reorder')

            // Undo Add box in Clip 1
            const u2 = history.undo(clips, activeId, selected, frame)
            clips = u2.clips
            activeId = u2.activeClipId
            assert(activeId === c1.id, 'Undo switched active clip back to Clip 1')
            assert(clips[0].scene.objects.length === 0, 'Undo removed box from Clip 1')
            assert(clips[1].scene.objects.length === 0, 'Clip 2 remained untouched')

            // Redo Add box and Reorder
            const r1 = history.redo(clips, activeId, selected, frame)
            clips = r1.clips
            assert(clips[0].scene.objects.length === 1, 'Redo 1 restored box in Clip 1')
            const r2 = history.redo(clips, activeId, selected, frame)
            clips = r2.clips
            assert(clips[0].id === c2.id && clips[1].id === c1.id, 'Redo 2 restored clip order [Two, One]')

            passed += 1
        }

        // =========================================================================
        // 6. ZIP ARCHIVE (.ffproj) SAVE / LOAD ROUND-TRIP WITH EMBEDDED IMAGES
        // =========================================================================
        console.log('\n[Test 6] ZIP .ffproj archive save/load round-trip with assets & multi-clip scenes')
        {
            const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
            const bgDataUrl = `data:image/png;base64,${pngBase64}`

            const seq = sceneFun.createDefaultSequence()
            seq.assets['bg_asset_1'] = {
                id: 'bg_asset_1',
                kind: 'image',
                name: 'sky.png',
                mimeType: 'image/png',
                dataUrl: bgDataUrl,
                width: 1,
                height: 1
            }
            seq.clips[0].name = 'Intro'
            seq.clips[0].scene.width = 1280
            seq.clips[0].scene.height = 720
            seq.clips[0].scene.background = {
                type: 'image',
                color: '#000000',
                imageAssetId: 'bg_asset_1',
                opacity: 0.9,
                fit: 'cover'
            }

            const scene2 = sceneFun.createEmptyScene({
                width: 1280,
                height: 720,
                background: { type: 'transparent', color: '#FFFFFF', opacity: 1, fit: 'cover' }
            })
            const star = factoryFun.createObjectFromAddKind('star', { x: 640, y: 360 }, 5)
            scene2.objects.push(star)
            const clip2 = sceneFun.createClip('Star Scene', scene2, 30)
            seq.clips.push(clip2)
            seq.activeClipId = clip2.id

            const zipBytes = exportUtil.buildProjectArchiveBytes(seq, 'Anime Pilot')
            assert(zipUtil.isZipBuffer(zipBytes), 'Generated .ffproj starts with valid PKZIP header')

            const zipEntries = await zipUtil.extractZipArchive(zipBytes)
            assert(zipEntries.has('project.json'), 'Archive contains project.json')
            assert(zipEntries.has('metadata.json'), 'Archive contains metadata.json')
            assert(zipEntries.has('assets/images/bg_asset_1.png'), 'Archive packs binary image inside assets/images/')

            const loaded = await importUtil.parseProjectArchive(zipBytes)
            assert(loaded.projectName === 'Anime Pilot', 'Project name round-tripped')
            assert(loaded.sequence.clips.length === 2, '2 clips loaded in exact order')
            assert(loaded.sequence.clips[0].name === 'Intro' && loaded.sequence.clips[1].name === 'Star Scene', 'Clip names & order preserved')
            assert(loaded.sequence.activeClipId === clip2.id, 'Active clip ID preserved')
            assert(loaded.sequence.clips[0].scene.background.type === 'image', 'Clip 1 background type preserved')
            assert(loaded.sequence.clips[0].scene.background.imageDataUrl === bgDataUrl, 'Clip 1 background image rehydrated cleanly from ZIP binary')
            assert(loaded.sequence.clips[1].scene.background.type === 'transparent', 'Clip 2 transparent background preserved')
            assert(loaded.sequence.clips[1].scene.objects[0].id === star.id, 'Clip 2 star object ID preserved')

            passed += 1
        }

        // =========================================================================
        // 7. LEGACY SINGLE-SCENE V2 MIGRATION
        // =========================================================================
        console.log('\n[Test 7] Legacy single-scene v2 JSON migration to multi-clip sequence')
        {
            const legacyObj = factoryFun.makeDesignerObject('legacy_rect', 'Hero Box', 'rect', 50, 60, 120, 80)
            const legacyPayload = JSON.stringify({
                app: 'SoftAni',
                formatVersion: '2.0',
                projectName: 'Old Project',
                objects: [legacyObj],
                animations: [{
                    id: 'a1',
                    objectId: 'legacy_rect',
                    keyframes: [{
                        id: 'kf_0',
                        frame: 0,
                        state: animFun.captureObjectState(legacyObj),
                        interpolation: 'linear'
                    }]
                }],
                animationSettings: { fps: 12, startFrame: 0, endFrame: 48, totalFrames: 48, loop: false }
            })

            const parsed = await importUtil.parseProjectJson({
                text: async () => legacyPayload,
                name: 'old.ffproj'
            })

            assert(parsed.sequence && parsed.sequence.clips.length === 1, 'Legacy project migrated into 1-clip sequence')
            assert(parsed.sequence.clips[0].fps === 12, 'Legacy FPS preserved')
            assert(parsed.sequence.clips[0].scene.animation.endFrame === 48, 'Legacy endFrame preserved')
            assert(parsed.sequence.clips[0].scene.objects[0].id === 'legacy_rect', 'Legacy object ID preserved')
            assert(parsed.sequence.clips[0].scene.animation.tracks[0].keyframes.length === 1, 'Legacy keyframe preserved')

            passed += 1
        }

    } catch (err) {
        console.error('\nStudio audit encountered error:', err)
    } finally {
        await server.close()
    }

    console.log('\n' + '='.repeat(70))
    console.log(`MULTI-SCENE STUDIO AUDIT: ${passed} / 7 SUITES VERIFIED (Failures: ${failed})`)
    console.log('='.repeat(70))

    if (failed > 0 || passed < 7) {
        process.exit(1)
    }
}

runStudioAudit()
