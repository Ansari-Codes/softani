<script setup lang="ts">
import { computed } from 'vue'

type ButtonMode = 'primary' | 'secondary' | 'outline' | 'ghost' | 'link'

const props = withDefaults(defineProps<{
    mode?: ButtonMode
    mini?: boolean
    icon?: string
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
}>(), {
    mode: 'primary',
    mini: false,
    icon: '',
    disabled: false,
    type: 'button'
})

const classes = computed(() => {
    const base = 'inline-flex items-center justify-center gap-2 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none'

    const modes: Record<ButtonMode, string> = {
        primary: 'bg-primary text-white hover:bg-primary-hover',
        secondary: 'bg-secondary text-text hover:bg-secondary-hover',
        outline: 'border border-border-strong bg-transparent text-text hover:bg-secondary',
        ghost: 'bg-transparent text-text hover:bg-secondary',
        link: 'bg-transparent text-primary hover:text-primary-dark hover:underline'
    }

    const sizes = props.mini
        ? 'size-9 rounded-control'
        : 'px-4 py-2 rounded-control text-sm'

    return `${base} ${modes[props.mode]} ${sizes}`
})
</script>

<template>
    <button
        :type="type"
        :disabled="disabled"
        :class="classes"
    >
        <span
            v-if="icon"
            class="material-icons select-none"
            :class="mini ? 'text-[20px]' : 'text-[18px]'"
        >
            {{ icon }}
        </span>

        <span v-if="!mini">
            <slot />
        </span>
    </button>
</template>
