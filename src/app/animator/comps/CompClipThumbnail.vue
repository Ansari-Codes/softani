<script setup lang="ts">
import { computed, useId } from 'vue'
import type { DesignerObject } from '@/app/designer/types'
import type { AnimationClip, ProjectAsset } from '@/app/animator/types'
import { evaluateSceneAtFrame } from '@/funcs/animation.fun'
import { evaluateCameraAtFrame } from '@/funcs/scene.fun'
import { getWorldOpacity, isAncestorHidden as isHierarchyAncestorHidden } from '@/funcs/hierarchy.fun'
import {
    backgroundFitToPreserveAspectRatio,
    cameraContentSvgTransform,
    getLinearGradientCoordinates,
    paintValue,
    renderObjectPathD,
    worldSvgTransform
} from '@/funcs/rendering.fun'

const uid = useId()
const gradPrefix = `${uid}-`
const thumbClipId = `thumb-clip-${uid}`

const props = withDefaults(defineProps<{
    clip: AnimationClip
    assets?: Record<string, ProjectAsset>
    previewFrame?: number
}>(), {
    previewFrame: undefined
})

const frameToRender = computed(() =>
    props.previewFrame !== undefined ? props.previewFrame : props.clip.scene.animation.startFrame
)

const evaluatedObjects = computed(() =>
    evaluateSceneAtFrame(props.clip.scene.objects, props.clip.scene.animation.tracks, frameToRender.value)
)

const hasHierarchy = computed(() =>
    evaluatedObjects.value.some(o => o.parentId !== undefined)
)

const visibleObjects = computed(() =>
    evaluatedObjects.value.filter(
        o => o.kind !== 'group' && !o.hidden && !isHierarchyAncestorHidden(o, evaluatedObjects.value)
    )
)

const evaluatedCamera = computed(() =>
    evaluateCameraAtFrame(
        props.clip.scene.camera,
        props.clip.scene.animation.cameraKeyframes,
        frameToRender.value
    )
)

const cameraTransform = computed(() =>
    cameraContentSvgTransform(evaluatedCamera.value, props.clip.scene.width, props.clip.scene.height)
)

const backgroundImageUrl = computed(() => {
    const bg = props.clip.scene.background
    if (bg.type !== 'image') return undefined
    return bg.imageDataUrl || (bg.imageAssetId ? props.assets?.[bg.imageAssetId]?.dataUrl : undefined)
})

function resolveObjectImage(obj: DesignerObject): string | undefined {
    return obj.imageData || (obj.imageAssetId ? props.assets?.[obj.imageAssetId]?.dataUrl : undefined)
}
</script>

<template>
    <div
        class="relative flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-canvas"
    >
        <!-- Transparent checkerboard pattern -->
        <div
            v-if="clip.scene.background.type === 'transparent'"
            class="absolute inset-0 opacity-60"
            style="background-image: linear-gradient(45deg, #d7e2ee 25%, transparent 25%), linear-gradient(-45deg, #d7e2ee 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d7e2ee 75%), linear-gradient(-45deg, transparent 75%, #d7e2ee 75%); background-size: 8px 8px; background-position: 0 0, 0 4px, 4px -4px, -4px 0;"
        />

        <svg
            class="h-full w-full"
            :viewBox="`0 0 ${clip.scene.width} ${clip.scene.height}`"
            preserveAspectRatio="xMidYMid meet"
        >
            <defs>
                <clipPath :id="thumbClipId">
                    <rect x="0" y="0" :width="clip.scene.width" :height="clip.scene.height" />
                </clipPath>
                <template v-for="obj in visibleObjects" :key="`${clip.id}-${obj.id}-grad`">
                    <linearGradient
                        v-if="obj.fillMode === 'gradient'"
                        :id="`${gradPrefix}${obj.id}-fill-gradient`"
                        v-bind="getLinearGradientCoordinates(obj.gradientAngle || 45)"
                    >
                        <stop offset="0%" :stop-color="obj.fill" />
                        <stop offset="100%" stop-color="#C084FC" />
                    </linearGradient>
                </template>
            </defs>

            <g :clip-path="`url(#${thumbClipId})`">
                <!-- Solid Background / Base Under Image -->
                <rect
                    v-if="clip.scene.background.type !== 'transparent'"
                    x="0"
                    y="0"
                    :width="clip.scene.width"
                    :height="clip.scene.height"
                    :fill="clip.scene.background.color || '#FFFFFF'"
                    :fill-opacity="clip.scene.background.type === 'color' ? (clip.scene.background.opacity ?? 1) : 1"
                />
                <image
                    v-if="clip.scene.background.type === 'image' && clip.scene.background.fixedToViewport && backgroundImageUrl"
                    x="0"
                    y="0"
                    :width="clip.scene.width"
                    :height="clip.scene.height"
                    :opacity="clip.scene.background.opacity ?? 1"
                    :preserveAspectRatio="backgroundFitToPreserveAspectRatio(clip.scene.background.fit)"
                    :href="backgroundImageUrl"
                />

                <!-- Scene Content (and world-space background image) through Camera -->
                <g :transform="cameraTransform">
                    <image
                        v-if="clip.scene.background.type === 'image' && !clip.scene.background.fixedToViewport && backgroundImageUrl"
                        x="0"
                        y="0"
                        :width="clip.scene.width"
                        :height="clip.scene.height"
                        :opacity="clip.scene.background.opacity ?? 1"
                        :preserveAspectRatio="backgroundFitToPreserveAspectRatio(clip.scene.background.fit)"
                        :href="backgroundImageUrl"
                    />
                    <g
                        v-for="obj in visibleObjects"
                        :key="obj.id"
                        :transform="worldSvgTransform(obj, evaluatedObjects, hasHierarchy)"
                        :opacity="hasHierarchy ? getWorldOpacity(obj, evaluatedObjects) : obj.opacity"
                    >
                        <rect
                            v-if="obj.kind === 'rect'"
                            :width="obj.width"
                            :height="obj.height"
                            :rx="obj.radius"
                            :fill="paintValue(obj, 'fill', gradPrefix)"
                            :stroke="paintValue(obj, 'stroke', gradPrefix)"
                            :stroke-width="obj.strokeWidth"
                        />
                        <ellipse
                            v-else-if="obj.kind === 'ellipse'"
                            :cx="obj.width / 2"
                            :cy="obj.height / 2"
                            :rx="obj.width / 2"
                            :ry="obj.height / 2"
                            :fill="paintValue(obj, 'fill', gradPrefix)"
                            :stroke="paintValue(obj, 'stroke', gradPrefix)"
                            :stroke-width="obj.strokeWidth"
                        />
                        <path
                            v-else-if="['polygon', 'star', 'line', 'curve', 'pen'].includes(obj.kind)"
                            :d="renderObjectPathD(obj)"
                            :fill="paintValue(obj, 'fill', gradPrefix)"
                            :stroke="paintValue(obj, 'stroke', gradPrefix)"
                            :stroke-width="obj.strokeWidth"
                        />
                        <text
                            v-else-if="obj.kind === 'text'"
                            x="0"
                            :y="obj.fontSize || 18"
                            :font-size="obj.fontSize || 18"
                            :fill="obj.fill"
                        >
                            {{ obj.text || 'Text' }}
                        </text>
                        <image
                            v-else-if="obj.kind === 'svg' && obj.svgData"
                            :href="`data:image/svg+xml;charset=utf-8,${encodeURIComponent(obj.svgData)}`"
                            :width="obj.width"
                            :height="obj.height"
                        />
                        <image
                            v-else-if="obj.kind === 'image' && resolveObjectImage(obj)"
                            :href="resolveObjectImage(obj)"
                            :width="obj.width"
                            :height="obj.height"
                            preserveAspectRatio="none"
                        />
                    </g>
                </g>
            </g>
        </svg>
    </div>
</template>
