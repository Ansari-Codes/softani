<script setup lang="ts">
withDefaults(defineProps<{
    modelValue?: string | number
    type?: string
    label?: string
    placeholder?: string
    icon?: string
    error?: string
    hint?: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    mini?: boolean
    size?: 'sm' | 'md' | 'lg'
}>(), {
    modelValue: '',
    type: 'text',
    label: '',
    placeholder: '',
    icon: '',
    error: '',
    hint: '',
    disabled: false,
    readonly: false,
    required: false,
    mini: false,
    size: 'md'
})

const emit = defineEmits<{
    'update:modelValue': [value: string]
    input: [value: string]
    change: [value: string]
}>()

function handleInput(event: Event) {
    const value = (event.target as HTMLInputElement).value

    emit('update:modelValue', value)
    emit('input', value)
}

function handleChange(event: Event) {
    const value = (event.target as HTMLInputElement).value
    emit('change', value)
}
</script>

<template>
    <div class="flex flex-col gap-1.5 w-full">
        <label
            v-if="label && !mini"
            class="text-sm font-medium text-text"
        >
            {{ label }}
            <span v-if="required" class="text-danger">*</span>
        </label>

        <div
            class="flex items-center gap-2 w-full rounded-control border bg-surface transition-colors"
            :class="[
                error
                    ? 'border-danger focus-within:ring-2 focus-within:ring-danger/20'
                    : 'border-border-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20',

                mini ? 'px-2 py-1 rounded-md' : '',
                !mini && size === 'sm' ? 'px-2.5 py-1.5' : '',
                !mini && size === 'md' ? 'px-3 py-2' : '',
                !mini && size === 'lg' ? 'px-4 py-3' : '',

                disabled ? 'opacity-50 cursor-not-allowed bg-secondary' : ''
            ]"
        >
            <span
                v-if="icon"
                class="material-icons text-muted select-none"
                :class="mini ? 'text-sm' : size === 'sm' ? 'text-base' : 'text-xl'"
            >
                {{ icon }}
            </span>

            <input
                :type="type"
                :value="modelValue"
                :placeholder="placeholder"
                :disabled="disabled"
                :readonly="readonly"
                :required="required"
                class="min-w-0 w-full bg-transparent outline-none text-text placeholder:text-subtle"
                :class="mini ? 'text-xs' : 'text-sm'"
                @input="handleInput"
                @change="handleChange"
            />

            <span
                v-if="$slots.suffix"
                class="text-muted shrink-0 text-xs"
            >
                <slot name="suffix" />
            </span>
        </div>

        <p v-if="!mini && error" class="text-xs text-danger">
            {{ error }}
        </p>

        <p v-else-if="!mini && hint" class="text-xs text-muted">
            {{ hint }}
        </p>
    </div>
</template>
