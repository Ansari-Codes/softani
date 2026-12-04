import type {
    BoundingBox,
    DesignerObject,
    Matrix2D,
    ParentDeletePolicy,
    Point,
    Transform2D
} from '@/app/designer/types'

export const IDENTITY_MATRIX: Matrix2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }

/**
 * Returns the canonical parent ID of an object, preferring explicit parentId
 * and falling back to legacy groupId only when parentId is undefined.
 */
export function getObjectParentId(obj: DesignerObject): string | null {
    if (obj.parentId !== undefined) return obj.parentId
    return obj.groupId ?? null
}

/**
 * Multiplies two 2D affine matrices: result = m1 * m2.
 */
export function multiplyMatrices(m1: Matrix2D, m2: Matrix2D): Matrix2D {
    return {
        a: m1.a * m2.a + m1.c * m2.b,
        b: m1.b * m2.a + m1.d * m2.b,
        c: m1.a * m2.c + m1.c * m2.d,
        d: m1.b * m2.c + m1.d * m2.d,
        tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
        ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty
    }
}

/**
 * Inverts a 2D affine matrix. Returns identity if singular.
 */
export function invertMatrix(m: Matrix2D): Matrix2D {
    const det = m.a * m.d - m.b * m.c
    if (Math.abs(det) < 1e-8) {
        return { ...IDENTITY_MATRIX }
    }
    const invDet = 1 / det
    return {
        a: m.d * invDet,
        b: -m.b * invDet,
        c: -m.c * invDet,
        d: m.a * invDet,
        tx: (m.c * m.ty - m.d * m.tx) * invDet,
        ty: (m.b * m.tx - m.a * m.ty) * invDet
    }
}

/**
 * Checks whether a 2D affine matrix is safely invertible.
 */
export function isMatrixInvertible(m: Matrix2D): boolean {
    return Math.abs(m.a * m.d - m.b * m.c) >= 1e-8
}

/**
 * Transforms a 2D point by an affine matrix.
 */
export function transformPoint(m: Matrix2D, p: Point): Point {
    return {
        x: m.a * p.x + m.c * p.y + m.tx,
        y: m.b * p.x + m.d * p.y + m.ty
    }
}

/**
 * Transforms a direction vector (ignoring translation) by the linear part of a matrix.
 */
export function transformVector(m: Matrix2D, v: Point): Point {
    return {
        x: m.a * v.x + m.c * v.y,
        y: m.b * v.x + m.d * v.y
    }
}

/**
 * Formats a Matrix2D into an SVG `matrix(a b c d tx ty)` string.
 */
export function matrixToSvgTransform(m: Matrix2D): string {
    const r = (n: number) => Math.round(n * 10000) / 10000
    return `matrix(${r(m.a)} ${r(m.b)} ${r(m.c)} ${r(m.d)} ${r(m.tx)} ${r(m.ty)})`
}

/**
 * Builds an object's local 2D transform matrix relative to its parent (or canvas for root objects).
 */
export function getLocalMatrix(obj: DesignerObject): Matrix2D {
    const pivotX = obj.pivotX !== undefined ? obj.pivotX : 0.5
    const pivotY = obj.pivotY !== undefined ? obj.pivotY : 0.5
    const px = obj.width * pivotX
    const py = obj.height * pivotY

    const rad = ((obj.rotation || 0) * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const sx = obj.scaleX ?? 1
    const sy = obj.scaleY ?? 1

    const a = cos * sx
    const b = sin * sx
    const c = -sin * sy
    const d = cos * sy

    const tx = obj.x + px - (a * px + c * py)
    const ty = obj.y + py - (b * px + d * py)

    return { a, b, c, d, tx, ty }
}

/**
 * Composes an object's world 2D affine matrix recursively:
 * WorldTransform(child) = WorldTransform(parent) * LocalTransform(child).
 * Protected against circular chains and missing parents.
 */
export function getWorldMatrix(
    objectOrId: DesignerObject | string,
    allObjects: DesignerObject[],
    cache?: Map<string, Matrix2D>
): Matrix2D {
    const map = new Map<string, DesignerObject>()
    for (const item of allObjects) map.set(item.id, item)

    const startObj = typeof objectOrId === 'string' ? map.get(objectOrId) : objectOrId
    if (!startObj) return { ...IDENTITY_MATRIX }

    if (cache?.has(startObj.id)) {
        return cache.get(startObj.id)!
    }

    const chain: DesignerObject[] = []
    const visited = new Set<string>()
    let curr: DesignerObject | undefined = startObj

    while (curr && !visited.has(curr.id)) {
        visited.add(curr.id)
        chain.push(curr)
        const pId = getObjectParentId(curr)
        curr = pId ? map.get(pId) : undefined
    }

    let world: Matrix2D = { ...IDENTITY_MATRIX }
    for (let i = chain.length - 1; i >= 0; i -= 1) {
        world = multiplyMatrices(world, getLocalMatrix(chain[i]))
    }

    cache?.set(startObj.id, world)
    return world
}

/**
 * Returns the world transform matrix of an object's parent (identity for roots).
 */
export function getParentWorldMatrix(
    obj: DesignerObject,
    allObjects: DesignerObject[]
): Matrix2D {
    const pId = getObjectParentId(obj)
    if (!pId) return { ...IDENTITY_MATRIX }
    const parent = allObjects.find(o => o.id === pId)
    if (!parent || parent.id === obj.id) return { ...IDENTITY_MATRIX }
    return getWorldMatrix(parent, allObjects)
}

/**
 * Decomposes a 2D affine matrix into Transform2D `{ x, y, rotation, scaleX, scaleY }`
 * for an object of known width, height, and normalized pivot.
 */
export function decomposeMatrixToTransform(
    matrix: Matrix2D,
    width: number,
    height: number,
    pivotX = 0.5,
    pivotY = 0.5,
    hintScaleX = 1
): Transform2D {
    const magX = Math.hypot(matrix.a, matrix.b)
    const magY = Math.hypot(matrix.c, matrix.d)

    let scaleX = magX
    let scaleY = magY
    let rotationRad = 0

    if (magX >= 1e-6) {
        const flipX = hintScaleX < 0
        scaleX = flipX ? -magX : magX
        const ux = (flipX ? -matrix.a : matrix.a) / magX
        const uy = (flipX ? -matrix.b : matrix.b) / magX
        rotationRad = Math.atan2(uy, ux)
        // Orthogonal vector (+90 deg CCW from local X) is (-uy, ux)
        scaleY = matrix.c * -uy + matrix.d * ux
    } else if (magY >= 1e-6) {
        scaleX = 0.001
        rotationRad = Math.atan2(-matrix.c, matrix.d)
        scaleY = magY
    } else {
        scaleX = 0.001
        scaleY = 0.001
        rotationRad = 0
    }

    const rotationDeg = Math.round(((rotationRad * 180) / Math.PI) * 1000) / 1000
    const cleanScaleX = Math.abs(scaleX) < 0.001 ? (scaleX < 0 ? -0.001 : 0.001) : Math.round(scaleX * 10000) / 10000
    const cleanScaleY = Math.abs(scaleY) < 0.001 ? (scaleY < 0 ? -0.001 : 0.001) : Math.round(scaleY * 10000) / 10000

    const cos = Math.cos(rotationRad)
    const sin = Math.sin(rotationRad)
    const a = cos * cleanScaleX
    const b = sin * cleanScaleX
    const c = -sin * cleanScaleY
    const d = cos * cleanScaleY

    const px = width * pivotX
    const py = height * pivotY

    const x = matrix.tx + a * px + c * py - px
    const y = matrix.ty + b * px + d * py - py

    return {
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        rotation: ((rotationDeg % 360) + 360) % 360 > 180
            ? (((rotationDeg % 360) + 360) % 360) - 360
            : (((rotationDeg % 360) + 360) % 360),
        scaleX: cleanScaleX,
        scaleY: cleanScaleY
    }
}

/**
 * Extracts world-space Transform2D of an object (including its world origin x/y,
 * composed world rotation, and world scale).
 */
export function getWorldTransform(
    obj: DesignerObject,
    allObjects: DesignerObject[]
): Transform2D {
    const worldMatrix = getWorldMatrix(obj, allObjects)
    const px = obj.pivotX !== undefined ? obj.pivotX : 0.5
    const py = obj.pivotY !== undefined ? obj.pivotY : 0.5
    return decomposeMatrixToTransform(worldMatrix, obj.width, obj.height, px, py, obj.scaleX)
}

/**
 * Returns true if setting `parentId` on `childId` would create a hierarchy cycle
 * (including self-parenting).
 */
export function wouldCreateCycle(
    childId: string,
    candidateParentId: string | null,
    allObjects: DesignerObject[]
): boolean {
    if (!candidateParentId) return false
    if (candidateParentId === childId) return true

    const map = new Map<string, DesignerObject>()
    for (const item of allObjects) map.set(item.id, item)

    const visited = new Set<string>([childId])
    let curr: string | null = candidateParentId
    while (curr) {
        if (visited.has(curr)) return true
        visited.add(curr)
        const parentObj = map.get(curr)
        curr = parentObj ? getObjectParentId(parentObj) : null
    }

    return false
}

/**
 * Returns true if the given object or any ancestor is hidden or locked.
 */
export function isAncestorHidden(obj: DesignerObject, allObjects: DesignerObject[]): boolean {
    const map = new Map<string, DesignerObject>()
    for (const item of allObjects) map.set(item.id, item)

    const visited = new Set<string>([obj.id])
    let pId = getObjectParentId(obj)
    while (pId && !visited.has(pId)) {
        visited.add(pId)
        const parent = map.get(pId)
        if (!parent) break
        if (parent.hidden) return true
        pId = getObjectParentId(parent)
    }
    return false
}

export function isAncestorLocked(obj: DesignerObject, allObjects: DesignerObject[]): boolean {
    if (obj.locked) return true
    const map = new Map<string, DesignerObject>()
    for (const item of allObjects) map.set(item.id, item)

    const visited = new Set<string>([obj.id])
    let pId = getObjectParentId(obj)
    while (pId && !visited.has(pId)) {
        visited.add(pId)
        const parent = map.get(pId)
        if (!parent) break
        if (parent.locked) return true
        pId = getObjectParentId(parent)
    }
    return false
}

/**
 * Computes effective world opacity by multiplying ancestor opacities down the tree.
 */
export function getWorldOpacity(obj: DesignerObject, allObjects: DesignerObject[]): number {
    const map = new Map<string, DesignerObject>()
    for (const item of allObjects) map.set(item.id, item)

    let opacity = obj.opacity ?? 1
    const visited = new Set<string>([obj.id])
    let pId = getObjectParentId(obj)
    while (pId && !visited.has(pId)) {
        visited.add(pId)
        const parent = map.get(pId)
        if (!parent) break
        opacity *= parent.opacity ?? 1
        pId = getObjectParentId(parent)
    }
    return Math.max(0, Math.min(1, opacity))
}

/**
 * Returns direct children of a parentId (preserving stacking order).
 */
export function getDirectChildren(parentId: string | null, allObjects: DesignerObject[]): DesignerObject[] {
    return allObjects.filter(obj => getObjectParentId(obj) === parentId)
}

/**
 * Collects all recursive descendant IDs for an object in valid non-cyclic trees.
 */
export function getAllDescendantIds(parentId: string, allObjects: DesignerObject[]): Set<string> {
    const result = new Set<string>()
    const queue = [parentId]
    const visited = new Set<string>([parentId])

    while (queue.length > 0) {
        const current = queue.shift()!
        for (const obj of allObjects) {
            if (getObjectParentId(obj) === current && !visited.has(obj.id)) {
                visited.add(obj.id)
                result.add(obj.id)
                queue.push(obj.id)
            }
        }
    }
    return result
}

/**
 * Filters a set of selected IDs to only the top-most selected ancestors.
 * If both a parent and child are selected, only the parent is returned,
 * ensuring collective transforms apply cleanly once per hierarchy subtree.
 */
export function filterTopMostSelectedIds(
    selectedIds: string[],
    allObjects: DesignerObject[]
): string[] {
    const selectedSet = new Set(selectedIds)
    const map = new Map<string, DesignerObject>()
    for (const item of allObjects) map.set(item.id, item)

    return selectedIds.filter(id => {
        const visited = new Set<string>([id])
        let curr = map.get(id)
        let pId = curr ? getObjectParentId(curr) : null
        while (pId && !visited.has(pId)) {
            if (selectedSet.has(pId)) return false
            visited.add(pId)
            curr = map.get(pId)
            pId = curr ? getObjectParentId(curr) : null
        }
        return true
    })
}

/**
 * Returns the 4 local bounding-box corners of an object mapped into world space.
 */
export function getWorldCorners(obj: DesignerObject, allObjects: DesignerObject[]): Point[] {
    const m = getWorldMatrix(obj, allObjects)
    return [
        transformPoint(m, { x: 0, y: 0 }),
        transformPoint(m, { x: obj.width, y: 0 }),
        transformPoint(m, { x: obj.width, y: obj.height }),
        transformPoint(m, { x: 0, y: obj.height })
    ]
}

/**
 * Computes world-space axis-aligned bounding box (AABB) of a single object.
 * For empty container nodes (kind === 'group') with children, computes union of descendants.
 */
export function computeWorldBounds(
    obj: DesignerObject,
    allObjects: DesignerObject[],
    visited: Set<string> = new Set()
): BoundingBox {
    if (visited.has(obj.id)) {
        return { x: obj.x, y: obj.y, width: Math.max(1, obj.width), height: Math.max(1, obj.height) }
    }
    visited.add(obj.id)

    const children = getDirectChildren(obj.id, allObjects)
    if (obj.kind === 'group' && children.length > 0) {
        const childBounds = children.map(c => computeWorldBounds(c, allObjects, visited))
        const left = Math.min(...childBounds.map(b => b.x))
        const top = Math.min(...childBounds.map(b => b.y))
        const right = Math.max(...childBounds.map(b => b.x + b.width))
        const bottom = Math.max(...childBounds.map(b => b.y + b.height))
        return {
            x: left,
            y: top,
            width: Math.max(1, right - left),
            height: Math.max(1, bottom - top)
        }
    }

    const corners = getWorldCorners(obj, allObjects)
    const xs = corners.map(p => p.x)
    const ys = corners.map(p => p.y)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const right = Math.max(...xs)
    const bottom = Math.max(...ys)

    return {
        x: left,
        y: top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top)
    }
}

/**
 * Computes union world bounding box for multiple objects (respecting hierarchy).
 */
export function computeCollectiveWorldBounds(
    objects: DesignerObject[],
    allObjects: DesignerObject[]
): BoundingBox | null {
    if (objects.length === 0) return null
    const bounds = objects.map(o => computeWorldBounds(o, allObjects))
    const left = Math.min(...bounds.map(b => b.x))
    const top = Math.min(...bounds.map(b => b.y))
    const right = Math.max(...bounds.map(b => b.x + b.width))
    const bottom = Math.max(...bounds.map(b => b.y + b.height))

    return {
        x: left,
        y: top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top)
    }
}

/**
 * Reparents `objectId` under `newParentId` (or root if null) while preserving its visual
 * world transform in the new parent's local coordinate space.
 * Also supports converting parentId/groupId cleanly.
 */
export function reparentObjectPreserveWorld(
    objects: DesignerObject[],
    objectId: string,
    newParentId: string | null
): { objects: DesignerObject[]; ok: boolean; reason?: string } {
    const target = objects.find(o => o.id === objectId)
    if (!target) return { objects, ok: false, reason: 'Object not found.' }

    if (newParentId && !objects.some(o => o.id === newParentId)) {
        return { objects, ok: false, reason: 'Target parent does not exist.' }
    }

    if (wouldCreateCycle(objectId, newParentId, objects)) {
        return { objects, ok: false, reason: 'Cannot parent an object inside itself or its descendants.' }
    }

    const currentParentId = getObjectParentId(target)
    if (currentParentId === newParentId && target.parentId !== undefined) {
        return { objects, ok: true }
    }

    const oldWorldMatrix = getWorldMatrix(target, objects)
    let newLocalMatrix = oldWorldMatrix

    if (newParentId) {
        const parentWorld = getWorldMatrix(newParentId, objects)
        if (!isMatrixInvertible(parentWorld)) {
            return { objects, ok: false, reason: 'Parent has zero scale and cannot accept reparented children.' }
        }
        newLocalMatrix = multiplyMatrices(invertMatrix(parentWorld), oldWorldMatrix)
    }

    const px = target.pivotX !== undefined ? target.pivotX : 0.5
    const py = target.pivotY !== undefined ? target.pivotY : 0.5
    const localTransform = decomposeMatrixToTransform(
        newLocalMatrix,
        target.width,
        target.height,
        px,
        py,
        target.scaleX
    )

    const updated = objects.map(obj => {
        if (obj.id !== objectId) return obj
        return {
            ...obj,
            parentId: newParentId,
            groupId: null,
            x: localTransform.x,
            y: localTransform.y,
            rotation: localTransform.rotation,
            scaleX: localTransform.scaleX,
            scaleY: localTransform.scaleY
        }
    })

    return { objects: updated, ok: true }
}

/**
 * Safely deletes an object with an explicit policy for any children:
 * - 'cascade': removes object and all recursive descendants
 * - 'promote-children': removes only the object and promotes its direct children to its parent (preserving their world transforms!)
 */
export function deleteObjectWithPolicy(
    objects: DesignerObject[],
    targetId: string,
    policy: ParentDeletePolicy
): DesignerObject[] {
    const target = objects.find(o => o.id === targetId)
    if (!target) return objects

    if (policy === 'cascade') {
        const toDelete = new Set<string>([targetId])
        for (const desc of getAllDescendantIds(targetId, objects)) {
            toDelete.add(desc)
        }
        return objects.filter(o => !toDelete.has(o.id))
    }

    // 'promote-children': preserve each direct child's world transform under grandparent/root
    const fallbackParentId = getObjectParentId(target)
    const directChildren = getDirectChildren(targetId, objects)
    let next = objects
    for (const child of directChildren) {
        const res = reparentObjectPreserveWorld(next, child.id, fallbackParentId)
        next = res.objects
    }
    return next.filter(o => o.id !== targetId)
}

/**
 * Sets an object's world-space Transform2D properties while storing updated local values relative to its parent.
 */
export function applyWorldTransformToObject(
    obj: DesignerObject,
    worldTarget: Partial<Transform2D>,
    allObjects: DesignerObject[]
): DesignerObject {
    const currWorld = getWorldTransform(obj, allObjects)
    const nextWorld: Transform2D = {
        x: worldTarget.x !== undefined ? worldTarget.x : currWorld.x,
        y: worldTarget.y !== undefined ? worldTarget.y : currWorld.y,
        rotation: worldTarget.rotation !== undefined ? worldTarget.rotation : currWorld.rotation,
        scaleX: worldTarget.scaleX !== undefined ? worldTarget.scaleX : currWorld.scaleX,
        scaleY: worldTarget.scaleY !== undefined ? worldTarget.scaleY : currWorld.scaleY
    }

    const parentId = getObjectParentId(obj)
    if (!parentId) {
        return {
            ...obj,
            x: nextWorld.x,
            y: nextWorld.y,
            rotation: nextWorld.rotation,
            scaleX: nextWorld.scaleX,
            scaleY: nextWorld.scaleY
        }
    }

    const parentWorld = getParentWorldMatrix(obj, allObjects)
    const fakeWorldObj: DesignerObject = {
        ...obj,
        x: nextWorld.x,
        y: nextWorld.y,
        rotation: nextWorld.rotation,
        scaleX: nextWorld.scaleX,
        scaleY: nextWorld.scaleY
    }
    const targetWorldMatrix = getLocalMatrix(fakeWorldObj)
    const localMatrix = isMatrixInvertible(parentWorld)
        ? multiplyMatrices(invertMatrix(parentWorld), targetWorldMatrix)
        : targetWorldMatrix

    const px = obj.pivotX !== undefined ? obj.pivotX : 0.5
    const py = obj.pivotY !== undefined ? obj.pivotY : 0.5
    const local = decomposeMatrixToTransform(localMatrix, obj.width, obj.height, px, py, nextWorld.scaleX)

    return {
        ...obj,
        x: local.x,
        y: local.y,
        rotation: local.rotation,
        scaleX: local.scaleX,
        scaleY: local.scaleY
    }
}

/**
 * Applies a collective world-space translation `(dx, dy)` to all top-most selected objects
 * relative to an immutable snapshot taken at drag start.
 */
export function applyCollectiveWorldTranslation(
    currentObjects: DesignerObject[],
    startSnapshot: DesignerObject[],
    topMostIds: string[],
    worldDx: number,
    worldDy: number
): DesignerObject[] {
    const startMap = new Map<string, DesignerObject>()
    for (const o of startSnapshot) startMap.set(o.id, o)
    const topSet = new Set(topMostIds)

    return currentObjects.map(obj => {
        if (!topSet.has(obj.id)) return obj
        const startObj = startMap.get(obj.id)
        if (!startObj || isAncestorLocked(startObj, startSnapshot)) return obj

        const parentWorld = getParentWorldMatrix(startObj, startSnapshot)
        const invLinear = invertMatrix({ ...parentWorld, tx: 0, ty: 0 })
        const localDelta = transformVector(invLinear, { x: worldDx, y: worldDy })

        return {
            ...obj,
            x: Math.round((startObj.x + localDelta.x) * 100) / 100,
            y: Math.round((startObj.y + localDelta.y) * 100) / 100
        }
    })
}

/**
 * Applies a collective world-space affine transform (around an arbitrary world pivot, such as
 * combined selection scale or rotation) cleanly to top-most selected objects,
 * mapping each top-most object's new world matrix back into its parent's local coordinate space.
 */
export function applyCollectiveWorldMatrixDelta(
    currentObjects: DesignerObject[],
    startSnapshot: DesignerObject[],
    topMostIds: string[],
    worldDeltaMatrix: Matrix2D
): DesignerObject[] {
    const startMap = new Map<string, DesignerObject>()
    for (const o of startSnapshot) startMap.set(o.id, o)
    const topSet = new Set(topMostIds)
    const worldCache = new Map<string, Matrix2D>()

    return currentObjects.map(obj => {
        if (!topSet.has(obj.id)) return obj
        const startObj = startMap.get(obj.id)
        if (!startObj || isAncestorLocked(startObj, startSnapshot)) return obj

        const startWorld = getWorldMatrix(startObj, startSnapshot, worldCache)
        const nextWorld = multiplyMatrices(worldDeltaMatrix, startWorld)
        const pId = getObjectParentId(startObj)
        const parentWorld = pId
            ? getWorldMatrix(pId, currentObjects)
            : { ...IDENTITY_MATRIX }

        const nextLocal = isMatrixInvertible(parentWorld)
            ? multiplyMatrices(invertMatrix(parentWorld), nextWorld)
            : nextWorld

        const px = startObj.pivotX !== undefined ? startObj.pivotX : 0.5
        const py = startObj.pivotY !== undefined ? startObj.pivotY : 0.5
        const local = decomposeMatrixToTransform(nextLocal, startObj.width, startObj.height, px, py, startObj.scaleX)

        return {
            ...obj,
            x: local.x,
            y: local.y,
            rotation: local.rotation,
            scaleX: local.scaleX,
            scaleY: local.scaleY
        }
    })
}

/**
 * Builds a world-space scale matrix anchored at `(anchorX, anchorY)`.
 */
export function makeWorldScaleMatrixAround(
    anchorX: number,
    anchorY: number,
    scaleX: number,
    scaleY: number
): Matrix2D {
    return {
        a: scaleX,
        b: 0,
        c: 0,
        d: scaleY,
        tx: anchorX * (1 - scaleX),
        ty: anchorY * (1 - scaleY)
    }
}

/**
 * Builds a world-space rotation matrix around `(centerX, centerY)`.
 */
export function makeWorldRotationMatrixAround(
    centerX: number,
    centerY: number,
    angleDeg: number
): Matrix2D {
    const rad = (angleDeg * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    return {
        a: cos,
        b: sin,
        c: -sin,
        d: cos,
        tx: centerX - (cos * centerX - sin * centerY),
        ty: centerY - (sin * centerX + cos * centerY)
    }
}

/**
 * Returns true if any object's world AABB intersects a marquee selection box.
 */
export function doesBoxIntersect(a: BoundingBox, b: BoundingBox): boolean {
    return !(
        a.x + a.width < b.x ||
        b.x + b.width < a.x ||
        a.y + a.height < b.y ||
        b.y + b.height < a.y
    )
}

/**
 * Safely migrates legacy Designer projects that used flat world coordinates + `groupId`
 * into clean `parentId` hierarchy with local transforms, preserving exact visual canvas placement.
 * Objects that already have explicit `parentId` defined are left untouched (idempotent).
 */
export function migrateLegacyGroupsToHierarchy(objects: DesignerObject[]): DesignerObject[] {
    if (!objects || objects.length === 0) return []

    const needsMigration = objects.some(o => o.parentId === undefined)
    if (!needsMigration) return objects

    const map = new Map<string, DesignerObject>()
    for (const o of objects) map.set(o.id, o)

    // Precompute legacy world matrices (for legacy objects where groupId held flat world coordinates)
    const legacyWorldMap = new Map<string, Matrix2D>()
    for (const o of objects) {
        legacyWorldMap.set(o.id, getLocalMatrix(o))
    }

    // Build parentId cleanly top-down so parent matrices resolve safely
    const resultMap = new Map<string, DesignerObject>()

    // Detect & break any cycles in legacy groupId
    function resolveMigrated(obj: DesignerObject, trail: Set<string>): DesignerObject {
        if (resultMap.has(obj.id)) return resultMap.get(obj.id)!

        if (obj.parentId !== undefined) {
            const clean = { ...obj, groupId: null }
            resultMap.set(obj.id, clean)
            return clean
        }

        const rawParentId = obj.groupId && map.has(obj.groupId) && !trail.has(obj.groupId) && obj.groupId !== obj.id
            ? obj.groupId
            : null

        if (!rawParentId) {
            const clean: DesignerObject = {
                ...obj,
                parentId: null,
                groupId: null
            }
            resultMap.set(obj.id, clean)
            return clean
        }

        trail.add(obj.id)
        const parentObj = map.get(rawParentId)!
        resolveMigrated(parentObj, trail)
        trail.delete(obj.id)

        // Legacy object stored flat world coordinates, so convert its legacy world matrix
        // into the resolved parent's world coordinate space.
        const parentWorld = getWorldMatrixFromResolved(rawParentId, resultMap)
        const childWorld = legacyWorldMap.get(obj.id) ?? getLocalMatrix(obj)
        const localMatrix = isMatrixInvertible(parentWorld)
            ? multiplyMatrices(invertMatrix(parentWorld), childWorld)
            : childWorld

        const px = obj.pivotX !== undefined ? obj.pivotX : 0.5
        const py = obj.pivotY !== undefined ? obj.pivotY : 0.5
        const local = decomposeMatrixToTransform(localMatrix, obj.width, obj.height, px, py, obj.scaleX)

        const clean: DesignerObject = {
            ...obj,
            parentId: rawParentId,
            groupId: null,
            x: local.x,
            y: local.y,
            rotation: local.rotation,
            scaleX: local.scaleX,
            scaleY: local.scaleY
        }
        resultMap.set(obj.id, clean)
        return clean
    }

    function getWorldMatrixFromResolved(id: string, resolved: Map<string, DesignerObject>): Matrix2D {
        const chain: DesignerObject[] = []
        const seen = new Set<string>()
        let curr = resolved.get(id)
        while (curr && !seen.has(curr.id)) {
            seen.add(curr.id)
            chain.push(curr)
            curr = curr.parentId ? resolved.get(curr.parentId) : undefined
        }
        let m: Matrix2D = { ...IDENTITY_MATRIX }
        for (let i = chain.length - 1; i >= 0; i -= 1) {
            m = multiplyMatrices(m, getLocalMatrix(chain[i]))
        }
        return m
    }

    return objects.map(o => resolveMigrated(o, new Set()))
}
