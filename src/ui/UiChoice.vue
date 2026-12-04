<script setup lang="ts">
import { computed } from 'vue'

type ChoiceType = 'checkboxes' | 'radiobox'
type ChoiceLayout = 'btn-row' | 'btn-col' | 'list-row' | 'list-col'

interface ChoiceOption {
    label: string
    value: string | number
    disabled?: boolean
}

const props = withDefaults(defineProps<{
    modelValue: string | number | Array<string | number> | null
    options: ChoiceOption[]
    type?: ChoiceType
    layout?: ChoiceLayout
    label?: string
    disabled?: boolean
    required?: boolean
    error?: string
    hint?: string
}>(), {
    type: 'radiobox',
    layout: 'list-col',
    label: '',
    disabled: false,
    required: false,
    error: '',
    hint: ''
})

const emit = defineEmits<{
    'update:modelValue': [value: string | number | Array<string | number> | null]
    change: [value: string | number | Array<string | number> | null]
}>()

const isButtonLayout = computed(() => props.layout.startsWith('btn'))
const isVertical = computed(() => props.layout.endsWith('col'))

const selectedValues = computed<Array<string | number>>(() => {
    if (props.type === 'checkboxes') {
        return Array.isArray(props.modelValue) ? props.modelValue : []
    }

    return props.modelValue === null ? [] : [props.modelValue as string | number]
})

function isSelected(value: string | number): boolean {
    return selectedValues.value.includes(value)
}

function selectOption(option: ChoiceOption) {
    if (props.disabled || option.disabled) return

    let nextValue: string | number | Array<string | number> | null

    if (props.type === 'checkboxes') {
        const current = [...selectedValues.value]

        nextValue = current.includes(option.value)
            ? current.filter(value => value !== option.value)
            : [...current, option.value]
    } else {
        nextValue = option.value
    }

    emit('update:modelValue', nextValue)
    emit('change', nextValue)
}
</script>

<template>
    <div class="flex flex-col gap-2">
        <label
            v-if="label"
            class="text-sm font-medium text-text"
        >
            {{ label }}
            <span v-if="required" class="text-danger">*</span>
        </label>

        <div
            class="flex gap-2"
            :class="{
                'flex-col': isVertical,
                'flex-row flex-wrap': !isVertical
            }"
            role="group"
            :aria-label="label || undefined"
        >
            <template v-for="option in options" :key="option.value">
                <!-- Button layout -->
                <button
                    v-if="isButtonLayout"
                    type="button"
                    :disabled="disabled || option.disabled"
                    :aria-pressed="isSelected(option.value)"
                    @click="selectOption(option)"
                    class="inline-flex items-center justify-center gap-2 rounded-control border px-4 py-2 text-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50"
                    :class="isSelected(option.value)
                        ? 'border-primary bg-primary text-white'
                        : 'border-border-strong bg-transparent text-text hover:bg-secondary'"
                >
                    <span
                        v-if="type === 'checkboxes'"
                        class="material-icons text-base"
                    >
                        {{ isSelected(option.value)
                            ? 'check_box'
                            : 'check_box_outline_blank' }}
                    </span>

                    <span
                        v-else
                        class="material-icons text-base"
                    >
                        {{ isSelected(option.value)
                            ? 'radio_button_checked'
                            : 'radio_button_unchecked' }}
                    </span>

                    {{ option.label }}
                </button>

                <!-- Standard list layout -->
                <label
                    v-else
                    class="inline-flex items-center gap-2 text-sm text-text"
                    :class="[
                        isVertical ? 'w-full' : 'w-auto',
                        disabled || option.disabled
                            ? 'cursor-not-allowed opacity-50'
                            : 'cursor-pointer'
                    ]"
                >
                    <input
                        :type="type === 'checkboxes' ? 'checkbox' : 'radio'"
                        :name="type === 'radiobox' ? `choice-${label || 'default'}` : undefined"
                        :checked="isSelected(option.value)"
                        :disabled="disabled || option.disabled"
                        :value="option.value"
                        @change="selectOption(option)"
                        class="size-4 accent-primary"
                    />

                    <span>{{ option.label }}</span>
                </label>
            </template>
        </div>

        <p v-if="error" class="text-xs text-danger">
            {{ error }}
        </p>

        <p v-else-if="hint" class="text-xs text-muted">
            {{ hint }}
        </p>
    </div>
</template>
