<script setup lang="ts">
import { ref } from 'vue'
import DesignerMain from '@/app/designer/Main.vue'
import AnimatorMain from '@/app/animator/Main.vue'
import UiButton from '@/ui/UiButton.vue'

type AppMode = 'welcome' | 'designer' | 'animator'

const activeMode = ref<AppMode>('welcome')
const designerMounted = ref(false)
const animatorMounted = ref(false)

function switchMode(mode: AppMode) {
    if (mode === 'designer') designerMounted.value = true
    if (mode === 'animator') animatorMounted.value = true
    activeMode.value = mode
}
</script>

<template>
    <main v-if="activeMode === 'welcome'" class="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-6 py-12">
        <div class="pointer-events-none absolute -left-32 -top-32 size-96 rounded-full bg-primary-light/70 blur-3xl"></div>
        <div class="pointer-events-none absolute -bottom-40 -right-28 size-120 rounded-full bg-secondary blur-3xl"></div>

        <section class="relative w-full max-w-5xl">
            <header class="mb-14 flex items-center justify-center gap-3">
                <span class="flex size-11 items-center justify-center rounded-xl bg-primary text-white shadow-panel">
                    <span class="material-icons text-[25px]">movie_edit</span>
                </span>
                <span class="text-xl font-semibold tracking-tight text-foreground">FrameForge</span>
            </header>

            <div class="mx-auto mb-10 max-w-2xl text-center">
                <p class="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-primary-dark">Creative Suite</p>
                <h1 class="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">What would you like to create?</h1>
                <p class="mx-auto mt-5 max-w-xl text-base leading-7 text-muted sm:text-lg">
                    Open Designer for vector rigging and presets, or Animator for multi-scene timeline production.
                </p>
            </div>

            <div class="mx-auto grid max-w-3xl gap-5 md:grid-cols-2">
                <article class="group flex flex-col rounded-card border border-border bg-surface p-7 shadow-panel transition-shadow duration-200 hover:border-primary/60 hover:shadow-floating">
                    <div class="mb-6 flex size-14 items-center justify-center rounded-2xl bg-primary-light text-primary-dark transition-colors group-hover:bg-primary group-hover:text-white">
                        <span class="material-icons text-[30px]">dashboard_customize</span>
                    </div>
                    <h2 class="text-xl font-semibold text-foreground">Designer</h2>
                    <p class="mt-2 min-h-12 text-sm leading-6 text-muted">
                        Independent vector design workspace with parent-child hierarchies, presets, and SVG/PNG/JSON export.
                    </p>
                    <UiButton class="mt-7 w-full" mode="primary" @click="switchMode('designer')">
                        <span>Open Designer</span>
                        <span class="material-icons text-[18px]">arrow_forward</span>
                    </UiButton>
                </article>

                <article class="group flex flex-col rounded-card border border-border bg-surface p-7 shadow-panel transition-shadow duration-200 hover:border-primary/60 hover:shadow-floating">
                    <div class="mb-6 flex size-14 items-center justify-center rounded-2xl bg-secondary text-primary-dark transition-colors group-hover:bg-primary group-hover:text-white">
                        <span class="material-icons text-[30px]">animation</span>
                    </div>
                    <h2 class="text-xl font-semibold text-foreground">Animator</h2>
                    <p class="mt-2 min-h-12 text-sm leading-6 text-muted">
                        Independent multi-scene 2D animation studio with keyframe timelines, camera animation, and video export.
                    </p>
                    <UiButton class="mt-7 w-full" mode="secondary" @click="switchMode('animator')">
                        <span>Open Animator</span>
                        <span class="material-icons text-[18px]">arrow_forward</span>
                    </UiButton>
                </article>
            </div>

            <p class="mt-10 text-center text-sm text-muted">
                Each application maintains its own independent document, canvas, and undo history.
            </p>
        </section>
    </main>

    <div v-show="activeMode !== 'welcome'" class="min-h-screen bg-background">
        <DesignerMain
            v-if="designerMounted"
            v-show="activeMode === 'designer'"
            :is-active="activeMode === 'designer'"
            @switch-mode="switchMode"
        />
        <AnimatorMain
            v-if="animatorMounted"
            v-show="activeMode === 'animator'"
            :is-active="activeMode === 'animator'"
            @switch-mode="switchMode"
        />
    </div>
</template>
