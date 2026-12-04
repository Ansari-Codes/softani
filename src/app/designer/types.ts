export type ObjectKind =
    | 'group'
    | 'rect'
    | 'ellipse'
    | 'polygon'
    | 'star'
    | 'line'
    | 'curve'
    | 'pen'
    | 'text'
    | 'svg'
    | 'image'

export type PaintMode = 'none' | 'solid' | 'gradient'

export type Tool =
    | 'select'
    | 'pointer'
    | 'rect'
    | 'ellipse'
    | 'polygon'
    | 'star'
    | 'line'
    | 'curve'
    | 'pen'
    | 'freeform'
    | 'text'
    | 'pan'

export type Interaction =
    | 'pan'
    | 'move'
    | 'scale'
    | 'rotate'
    | 'point'
    | 'handle'
    | 'pen'
    | 'draw'
    | 'marquee'
    | 'anchor-marquee'
    | null

export type Point = { x: number; y: number }

export type AnchorType = 'corner' | 'smooth' | 'symmetric'

export interface PathAnchor {
    id: string
    x: number
    y: number
    type: AnchorType
    // handleIn and handleOut are relative coordinate offsets from (x, y)
    handleIn: Point | null
    handleOut: Point | null
}

export type PathQuality = 'precise' | 'balanced' | 'simplified'

export interface BoundingBox {
    x: number
    y: number
    width: number
    height: number
}

export interface GradientStop {
    offset: number
    color: string
    opacity?: number
}

export interface DesignerObject {
    id: string
    name: string
    kind: ObjectKind
    x: number
    y: number
    width: number
    height: number
    rotation: number
    scaleX: number
    scaleY: number
    opacity: number
    fillMode: PaintMode
    fill: string
    gradientAngle?: number
    gradientStops?: GradientStop[]
    strokeMode: PaintMode
    stroke: string
    strokeWidth: number
    strokeOpacity?: number
    strokeDash?: string
    strokeLinecap?: 'butt' | 'round' | 'square'
    strokeLinejoin?: 'miter' | 'round' | 'bevel'
    radius: number
    hidden: boolean
    locked: boolean
    parentId?: string | null
    groupId: string | null
    relativeTo?: string | null
    pivotX?: number
    pivotY?: number
    closed?: boolean
    points: Point[]
    anchors?: PathAnchor[]
    text?: string
    fontSize?: number
    fontFamily?: string
    fontWeight?: string
    textAlign?: 'left' | 'center' | 'right'
    svgData?: string
    imageAssetId?: string
    imageData?: string
}

export interface Matrix2D {
    a: number
    b: number
    c: number
    d: number
    tx: number
    ty: number
}

export interface Transform2D {
    x: number
    y: number
    rotation: number
    scaleX: number
    scaleY: number
}

export type ParentDeletePolicy = 'cascade' | 'promote-children'

export interface PresetPropertySnapshot {
    x: number
    y: number
    width: number
    height: number
    rotation: number
    scaleX: number
    scaleY: number
    opacity: number
    pivotX?: number
    pivotY?: number
    fillMode: PaintMode
    fill: string
    gradientAngle?: number
    gradientStops?: GradientStop[]
    strokeMode: PaintMode
    stroke: string
    strokeWidth: number
    strokeOpacity?: number
    strokeDash?: string
    strokeLinecap?: 'butt' | 'round' | 'square'
    strokeLinejoin?: 'miter' | 'round' | 'bevel'
    radius: number
    hidden: boolean
    closed?: boolean
    points: Point[]
    anchors?: PathAnchor[]
    text?: string
    fontSize?: number
    fontFamily?: string
    fontWeight?: string
    textAlign?: 'left' | 'center' | 'right'
    svgData?: string
    imageAssetId?: string
    imageData?: string
}

export interface PresetElementSnapshot {
    slotId: string
    slotName: string
    kind: ObjectKind
    parentSlotId: string | null
    state: PresetPropertySnapshot
}

export interface DesignerPreset {
    id: string
    name: string
    category: string
    createdAt: string
    updatedAt: string
    elements: PresetElementSnapshot[]
}

export interface LayerRow {
    object: DesignerObject
    depth: number
    hasChildren?: boolean
    isExpanded?: boolean
}

export interface DraftPath {
    kind: 'polygon' | 'pen' | 'freeform' | 'line' | 'curve'
    points: Point[]
    anchors?: PathAnchor[]
    currentHandle?: Point | null
    closed?: boolean
}

export type AddObjectKind =
    | 'ellipse'
    | 'rect'
    | 'rounded-rect'
    | 'triangle'
    | 'polygon'
    | 'star'
    | 'line'
    | 'curve'
    | 'pen'
    | 'freeform'
    | 'text'
    | 'custom-polygon'
    | 'custom-pen'

export type AlignDirection =
    | 'left'
    | 'center-h'
    | 'right'
    | 'top'
    | 'center-v'
    | 'bottom'
    | 'distribute-h'
    | 'distribute-v'
