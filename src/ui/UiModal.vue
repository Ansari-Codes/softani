<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full'

const props = withDefaults(defineProps<{
    modelValue: boolean
    title?: string
    description?: string
    size?: ModalSize
    closeable?: boolean
    closeOnBackdrop?: boolean
    closeOnEscape?: boolean
}>(), {
    title: '',
    description: '',
    size: 'md',
    closeable: true,
    closeOnBackdrop: true,
    closeOnEscape: true
})

const emit = defineEmits<{
    'update:modelValue': [value: boolean]
    close: []
    open: []
}>()

const sizeClasses: Record<ModalSize, string> = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-[calc(100vw-2rem)]'
}

const modalSize = computed(() => sizeClasses[props.size])

function close() {
    if (!props.closeable) return

    emit('update:modelValue', false)
    emit('close')
}

function handleBackdropClick(event: MouseEvent) {
    if (
        props.closeOnBackdrop &&
        event.target === event.currentTarget
    ) {
        close()
    }
}

function handleKeydown(event: KeyboardEvent) {
    if (
        props.modelValue &&
        props.closeOnEscape &&
        event.key === 'Escape'
    ) {
        close()
    }
}

watch(
    () => props.modelValue,
    (visible, previous) => {
        if (visible && !previous) {
            emit('open')
        }
    }
)

onMounted(() => {
    document.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
    document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
    <Teleport to="body">
        <Transition
            enter-active-class="transition-opacity duration-100"
            enter-from-class="opacity-0"
            enter-to-class="opacity-100"
            leave-active-class="transition-opacity duration-100"
            leave-from-class="opacity-100"
            leave-to-class="opacity-0"
        >
            <div
                v-if="modelValue"
                class="fixed inset-0 z-100 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
                @mousedown.self="handleBackdropClick"
            >
                <Transition
                    appear
                    enter-active-class="transition-opacity duration-100"
                    enter-from-class="opacity-0"
                    enter-to-class="opacity-100"
                    leave-active-class="transition-opacity duration-100"
                    leave-from-class="opacity-100"
                    leave-to-class="opacity-0"
                >
                    <section
                        v-if="modelValue"
                        role="dialog"
                        aria-modal="true"
                        :aria-label="title || 'Dialog'"
                        class="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
                        :class="[modalSize, size === 'full' ? 'h-[calc(100vh-2rem)]' : 'max-h-[calc(100vh-2rem)]']"
                    >
                        <!-- Header -->
                        <header
                            v-if="title || description || $slots.header || closeable"
                            class="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-3.5"
                        >
                            <div class="min-w-0 flex-1">
                                <slot name="header">
                                    <h2
                                        v-if="title"
                                        class="text-lg font-semibold text-foreground"
                                    >
                                        {{ title }}
                                    </h2>

                                    <p
                                        v-if="description"
                                        class="mt-1 text-sm text-muted"
                                    >
                                        {{ description }}
                                    </p>
                                </slot>
                            </div>

                            <button
                                v-if="closeable"
                                type="button"
                                aria-label="Close dialog"
                                @click="close"
                                class="flex size-8 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-secondary hover:text-foreground"
                            >
                                <span class="material-icons text-xl">close</span>
                            </button>
                        </header>

                        <!-- Body -->
                        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                            <slot />
                        </div>

                        <!-- Footer -->
                        <footer
                            v-if="$slots.footer"
                            class="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-5 py-3"
                        >
                            <slot name="footer" />
                        </footer>
                    </section>
                </Transition>
            </div>
        </Transition>
    </Teleport>
</template>
