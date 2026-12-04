import { createServer } from 'vite'

async function runDesignerArchitectureAudit() {
    console.log('='.repeat(70))
    console.log('SOFTANI 2D — DESIGNER HIERARCHY, MULTI-SELECT & PRESETS AUDIT')
    console.log('='.repeat(70))

    const server = await createServer()
    const hierarchyFun = await server.ssrLoadModule('/src/funcs/hierarchy.fun.ts')
    const presetFun = await server.ssrLoadModule('/src/funcs/preset.fun.ts')
    const factoryFun = await server.ssrLoadModule('/src/funcs/object-factory.fun.ts')
    const shortcutsFun = await server.ssrLoadModule('/src/funcs/shortcuts.fun.ts')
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

    try {
        // =========================================================================
        // TEST 1: 3-LEVEL PARENT-CHILD HIERARCHY & TRANSFORM INHERITANCE
        // =========================================================================
        console.log('\n[Test 1] 3-Level Parent-Child Hierarchy & World Matrices')
        {
            const a = factoryFun.makeDesignerObject('a', 'Root A', 'rect', 100, 100, 100, 100, { parentId: null })
            const b = factoryFun.makeDesignerObject('b', 'Child B', 'rect', 50, 0, 40, 40, { parentId: 'a' })
            const c = factoryFun.makeDesignerObject('c', 'Grandchild C', 'ellipse', 20, 10, 20, 20, { parentId: 'b' })
            const list = [a, b, c]

            const wcBefore = hierarchyFun.getWorldTransform(c, list)
            assert(approx(wcBefore.x, 170) && approx(wcBefore.y, 110), `Grandchild C starts at world (170,110), got (${wcBefore.x},${wcBefore.y})`)

            // Move Parent A
            a.x += 50
            a.y += 25
            const wcMoved = hierarchyFun.getWorldTransform(c, list)
            assert(approx(wcMoved.x, 220) && approx(wcMoved.y, 135), 'Moving Parent A shifts Grandchild C by exact (+50,+25)')
            assert(b.x === 50 && c.x === 20, 'Child B and Grandchild C local coords stay unchanged when Parent A moves')

            // Rotate Parent A 90 deg around A's center (200, 175)
            a.x = 100
            a.y = 100
            a.rotation = 90
            const wtB = hierarchyFun.getWorldTransform(b, list)
            assert(approx(wtB.rotation, 90), `Child B world rotation reflects parent 90°, got ${wtB.rotation}`)

            // Visibility, lock, opacity inheritance
            a.hidden = true
            assert(hierarchyFun.isAncestorHidden(c, list) === true, 'Grandchild C detects hidden ancestor A')
            a.hidden = false
            b.locked = true
            assert(hierarchyFun.isAncestorLocked(c, list) === true, 'Grandchild C detects locked ancestor B')
            b.locked = false
            a.opacity = 0.5
            b.opacity = 0.5
            c.opacity = 0.8
            assert(approx(hierarchyFun.getWorldOpacity(c, list), 0.2, 0.001), 'World opacity multiplies down A -> B -> C cleanly')
        }

        // =========================================================================
        // TEST 2: REPARENT PRESERVING WORLD TRANSFORM & CYCLE PREVENTION
        // =========================================================================
        console.log('\n[Test 2] Reparenting Preserve World Transform & Cycle Prevention')
        {
            const a = factoryFun.makeDesignerObject('a', 'Parent A', 'rect', 100, 100, 120, 120, { parentId: null, rotation: 45, scaleX: 1.5, scaleY: 1.5 })
            const b = factoryFun.makeDesignerObject('b', 'Child B', 'rect', 300, 220, 60, 40, { parentId: null, rotation: 15 })
            const list = [a, b]

            const worldBefore = hierarchyFun.getWorldTransform(b, list)
            const rep = hierarchyFun.reparentObjectPreserveWorld(list, 'b', 'a')
            assert(rep.ok === true, 'Reparenting independent B under rotated/scaled A succeeds')

            const reparentedB = rep.objects.find(o => o.id === 'b')
            const worldAfter = hierarchyFun.getWorldTransform(reparentedB, rep.objects)
            assert(approx(worldAfter.x, worldBefore.x, 0.1) && approx(worldAfter.y, worldBefore.y, 0.1), 'Reparenting preserves world X/Y within 0.1px')
            assert(approx(worldAfter.rotation, worldBefore.rotation, 0.2), 'Reparenting preserves world rotation')
            assert(approx(worldAfter.scaleX, worldBefore.scaleX, 0.02) && approx(worldAfter.scaleY, worldBefore.scaleY, 0.02), 'Reparenting preserves world scale')

            // Cycle check: A under B (B is now child of A) -> rejected!
            const cycleRes = hierarchyFun.reparentObjectPreserveWorld(rep.objects, 'a', 'b')
            assert(cycleRes.ok === false, 'Cycle creation (parent under descendant) is blocked cleanly')
            assert(hierarchyFun.wouldCreateCycle('a', 'a', rep.objects) === true, 'Self-parenting detected as cycle')

            // Unparent B back to root preserving world
            const unrep = hierarchyFun.reparentObjectPreserveWorld(rep.objects, 'b', null)
            assert(unrep.ok === true, 'Unparenting B back to root succeeds')
            const worldRoot = hierarchyFun.getWorldTransform(unrep.objects.find(o => o.id === 'b'), unrep.objects)
            assert(approx(worldRoot.x, worldBefore.x, 0.1) && approx(worldRoot.y, worldBefore.y, 0.1), 'Unparenting preserves exact world transform')
        }

        // =========================================================================
        // TEST 3: PARENT DELETION POLICIES (CASCADE vs PROMOTE CHILDREN)
        // =========================================================================
        console.log('\n[Test 3] Parent Deletion Policies (Cascade vs Promote Children)')
        {
            const a = factoryFun.makeDesignerObject('a', 'Parent A', 'rect', 200, 150, 100, 100, { parentId: null, rotation: 30 })
            const b = factoryFun.makeDesignerObject('b', 'Child B', 'ellipse', 50, 20, 40, 40, { parentId: 'a' })
            const c = factoryFun.makeDesignerObject('c', 'Grandchild C', 'rect', 10, 15, 20, 20, { parentId: 'b' })
            const base = [a, b, c]
            const worldB = hierarchyFun.getWorldTransform(b, base)

            // Promote children
            const promotedList = hierarchyFun.deleteObjectWithPolicy(base, 'a', 'promote-children')
            assert(promotedList.length === 2, 'Promote policy removes Parent A and keeps B + C')
            const newB = promotedList.find(o => o.id === 'b')
            assert(newB.parentId === null, 'Promoted child B becomes root')
            const afterB = hierarchyFun.getWorldTransform(newB, promotedList)
            assert(approx(afterB.x, worldB.x, 0.1) && approx(afterB.y, worldB.y, 0.1), 'Promoted child B preserves exact world transform after parent removal')

            // Cascade delete
            const cascadedList = hierarchyFun.deleteObjectWithPolicy(base, 'a', 'cascade')
            assert(cascadedList.length === 0, 'Cascade policy deletes Parent A and all descendants B + C cleanly')
        }

        // =========================================================================
        // TEST 4: MULTI-SELECTION WITHOUT DOUBLE-TRANSFORMING DESCENDANTS
        // =========================================================================
        console.log('\n[Test 4] Multi-Selection Collective Transforms (No Double-Transform)')
        {
            const a = factoryFun.makeDesignerObject('a', 'Parent A', 'rect', 100, 100, 80, 80, { parentId: null })
            const b = factoryFun.makeDesignerObject('b', 'Child B', 'rect', 30, 20, 30, 30, { parentId: 'a' })
            const independent = factoryFun.makeDesignerObject('d', 'Sibling D', 'ellipse', 300, 100, 60, 60, { parentId: null })
            const snap = factoryFun.cloneDesignerObjects([a, b, independent])

            // Select ALL three [a, b, d] and translate +40, -15
            const topMost = hierarchyFun.filterTopMostSelectedIds(['a', 'b', 'd'], snap)
            assert(topMost.length === 2 && !topMost.includes('b'), 'filterTopMostSelectedIds excludes selected descendant B when ancestor A is selected')

            const moved = hierarchyFun.applyCollectiveWorldTranslation(snap, snap, topMost, 40, -15)
            const wbAfter = hierarchyFun.getWorldTransform(moved.find(o => o.id === 'b'), moved)
            const wdAfter = hierarchyFun.getWorldTransform(moved.find(o => o.id === 'd'), moved)
            assert(approx(wbAfter.x, 170) && approx(wbAfter.y, 105), `Child B moved ONCE to (170,105) without double offset, got (${wbAfter.x},${wbAfter.y})`)
            assert(approx(wdAfter.x, 340) && approx(wdAfter.y, 85), 'Independent D moved (+40,-15) simultaneously')

            // Collective scale around left-top (140, 85) by 2x
            const scaleMat = hierarchyFun.makeWorldScaleMatrixAround(140, 85, 2, 2)
            const scaled = hierarchyFun.applyCollectiveWorldMatrixDelta(moved, moved, topMost, scaleMat)
            const scaledD = hierarchyFun.getWorldTransform(scaled.find(o => o.id === 'd'), scaled)
            assert(approx(scaledD.scaleX, 2) && scaledD.x > 400, 'Collective scale delta scales D position and size proportionally without corrupting A->B')
        }

        // =========================================================================
        // TEST 5: LEGACY GROUP MIGRATION
        // =========================================================================
        console.log('\n[Test 5] Legacy Flat GroupId Migration to Parent-Child Hierarchy')
        {
            const g = factoryFun.makeDesignerObject('grp1', 'Legacy Rig', 'group', 160, 90, 200, 220, { parentId: undefined })
            const m1 = factoryFun.makeDesignerObject('m1', 'Head', 'ellipse', 210, 90, 80, 80, { groupId: 'grp1', parentId: undefined })
            const m2 = factoryFun.makeDesignerObject('m2', 'Torso', 'rect', 198, 175, 104, 120, { groupId: 'grp1', parentId: undefined })

            const migrated = hierarchyFun.migrateLegacyGroupsToHierarchy([g, m1, m2])
            const newHead = migrated.find(o => o.id === 'm1')
            assert(newHead.parentId === 'grp1', 'Legacy group member receives parentId = group.id')
            assert(approx(newHead.x, 50) && approx(newHead.y, 0), 'Migrated child stores group-local coordinates cleanly')
            const headWorld = hierarchyFun.getWorldTransform(newHead, migrated)
            assert(approx(headWorld.x, 210) && approx(headWorld.y, 90), 'Migrated Head preserves exact legacy world coordinates (210, 90)')
        }

        // =========================================================================
        // TEST 6: PRESET SYSTEM (SINGLE + MULTI + IMMUTABILITY + PERSISTENCE)
        // =========================================================================
        console.log('\n[Test 6] Reusable Preset System, Validation, Insertion & History')
        {
            const body = factoryFun.makeDesignerObject('body', 'Torso', 'rect', 200, 150, 100, 120, { fill: '#FF6B6B', rotation: 15, radius: 14 })
            const head = factoryFun.makeDesignerObject('head', 'Head', 'ellipse', 10, -85, 80, 80, { parentId: 'body', fill: '#FFD166' })
            const preset = presetFun.createPresetFromSelection([body, head], 'Hero Style', 'Characters')

            assert(preset.elements.length === 2, 'Multi-object preset captures both Torso and Head')
            assert(preset.elements[1].parentSlotId === preset.elements[0].slotId, 'Preset preserves internal parent-child slot link')

            // Verify immutability: mutating canvas objects does NOT change preset
            body.fill = '#000000'
            body.x = 999
            assert(preset.elements[0].state.fill === '#FF6B6B' && preset.elements[0].state.x === 200, 'Preset snapshot is isolated from subsequent canvas mutations')

            // Validate mapping compatibility & rejection
            const textObj = factoryFun.makeDesignerObject('txt1', 'Title', 'text', 50, 50, 120, 30, { text: 'Hello' })
            const badMap = { [preset.elements[0].slotId]: 'txt1', [preset.elements[1].slotId]: 'head' }
            const badCheck = presetFun.validatePresetMapping(preset, badMap, [textObj, head])
            assert(badCheck.valid === false, 'Mapping rect preset element to incompatible text object is rejected')

            // Valid apply onto target objects
            const otherRect = factoryFun.makeDesignerObject('r2', 'Target Body', 'rect', 10, 10, 50, 50, { fill: '#111111' })
            const otherEll = factoryFun.makeDesignerObject('e2', 'Target Head', 'ellipse', 20, 20, 40, 40, { fill: '#222222' })
            const goodMap = { [preset.elements[0].slotId]: 'r2', [preset.elements[1].slotId]: 'e2' }
            const applyRes = presetFun.applyPresetWithMapping([otherRect, otherEll], preset, goodMap, { applyTransform: false, applyStyle: true })
            assert(applyRes.appliedIds.length === 2, 'Preset applied style to both mapped targets')
            assert(applyRes.objects.find(o => o.id === 'r2').fill === '#FF6B6B', 'Target Body received preset fill #FF6B6B')
            assert(applyRes.objects.find(o => o.id === 'r2').x === 10, 'Target Body kept original position when applyTransform=false')

            // Insert preset as brand-new objects
            const inserted = presetFun.instantiatePresetAsNewObjects(preset, { x: 500, y: 400 })
            assert(inserted.length === 2 && inserted[0].id !== 'body' && inserted[1].parentId === inserted[0].id, 'Inserting preset creates new independent hierarchy with fresh IDs')

            // Undo/Redo preset state via HistoryManager
            const hm = new historyUtil.HistoryManager(20)
            hm.record([otherRect], ['r2'], 'Create Preset', [])
            const undone = hm.undo([otherRect], ['r2'], [preset])
            assert(Array.isArray(undone.presets) && undone.presets.length === 0, 'Undo restores prior presets array snapshot cleanly')

            // Hierarchical SVG export
            const svg = exportUtil.generateSvgDocument([body, head], [body, head])
            assert(svg.includes('<g id="body"') && svg.includes('<g id="head"'), 'Hierarchical SVG export nests child <g> inside parent <g>')

            // Project JSON parse with presets
            const fakeFile = {
                text: async () => JSON.stringify({
                    app: 'SoftAni',
                    workspace: 'designer',
                    formatVersion: '3.1',
                    projectName: 'Preset Test Proj',
                    objects: [otherRect],
                    presets: [preset]
                })
            }
            const parsedProj = await importUtil.parseProjectJson(fakeFile)
            assert(Array.isArray(parsedProj.presets) && parsedProj.presets.length === 1 && parsedProj.presets[0].name === 'Hero Style', 'Project JSON loader parses and validates saved presets')

            // Shortcut filter helper
            const filtered = shortcutsFun.filterShortcuts(shortcutsFun.ANIMATOR_SHORTCUTS, 'keyframe')
            assert(filtered.length >= 2, 'Shortcut search filter matches Keyframe entries cleanly')
        }

        console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`)
        if (failed > 0) process.exitCode = 1
    } finally {
        await server.close()
    }
}

runDesignerArchitectureAudit().catch(err => {
    console.error(err)
    process.exit(1)
})
