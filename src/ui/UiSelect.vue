<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'

interface SelectOption {
    label: string
    value: string | number
    disabled?: boolean
}

const props = withDefaults(defineProps<{
    modelValue?: string | number | null
    options?: SelectOption[]
    label?: string
    placeholder?: string
    icon?: string
    error?: string
    hint?: string
    disabled?: boolean
    required?: boolean
    mini?: boolean
    searchable?: boolean
}>(), {
    modelValue: null,
    options: () => [],
    label: '',
    placeholder: 'Select an option',
    icon: '',
    error: '',
    hint: '',
    disabled: false,
    required: false,
    mini: false,
    searchable: false
})

const emit = defineEmits<{
    'update:modelValue': [value: string | number | null]
    change: [value: string | number | null]
}>()

const isOpen = ref(false)
const search = ref('')
const selectRef = ref<HTMLElement | null>(null)

const selectedOption = computed(() =>
    props.options.find(option => option.value === props.modelValue)
)

const filteredOptions = computed(() => {
    const query = search.value.trim().toLowerCase()

    if (!query) return props.options

    return props.options.filter(option =>
        option.label.toLowerCase().includes(query)
    )
})

function selectOption(option: SelectOption) {
    if (option.disabled) return

    emit('update:modelValue', option.value)
    emit('change', option.value)

    isOpen.value = false
    search.value = ''
}

function toggleDropdown() {
    if (props.disabled) return

    isOpen.value = !isOpen.value

    if (!isOpen.value) {
        search.value = ''
    }
}

function closeDropdown(event: MouseEvent) {
    if (
        selectRef.value &&
        !selectRef.value.contains(event.target as Node)
    ) {
        isOpen.value = false
        search.value = ''
    }
}

function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        isOpen.value = false
        search.value = ''
    }
}

onMounted(() => {
    document.addEventListener('click', closeDropdown)
    document.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
    document.removeEventListener('click', closeDropdown)
    document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
    <div
        ref="selectRef"
        class="relative flex flex-col gap-1.5 w-full"
    >
        <!-- Label -->
        <label
            v-if="label && !mini"
            class="text-sm font-medium text-text"
        >
            {{ label }}
            <span v-if="required" class="text-danger">*</span>
        </label>

        <!-- Select Trigger -->
        <button
            type="button"
            :disabled="disabled"
            :aria-expanded="isOpen"
            aria-haspopup="listbox"
            @click="toggleDropdown"
            class="group flex items-center gap-2 w-full text-left bg-surface border rounded-control transition-all duration-150 outline-none"
            :class="[
                error
                    ? 'border-danger'
                    : isOpen
                        ? 'border-primary ring-2 ring-primary/15'
                        : 'border-border-strong hover:border-primary/60',

                mini ? 'px-2 py-1.5 min-h-8' : 'px-3 py-2.5 min-h-10',

                disabled
                    ? 'opacity-50 cursor-not-allowed bg-secondary'
                    : 'cursor-pointer'
            ]"
        >
            <span
                v-if="icon"
                class="material-icons text-muted shrink-0"
                :class="mini ? 'text-base' : 'text-xl'"
            >
                {{ icon }}
            </span>

            <span
                class="flex-1 min-w-0 truncate"
                :class="[
                    mini ? 'text-xs' : 'text-sm',
                    selectedOption ? 'text-text' : 'text-subtle'
                ]"
            >
                {{ selectedOption?.label || placeholder }}
            </span>

            <span
                class="material-icons text-muted shrink-0 transition-transform duration-200"
                :class="[
                    mini ? 'text-base' : 'text-lg',
                    isOpen ? 'rotate-180' : ''
                ]"
            >
                expand_more
            </span>
        </button>

        <!-- Dropdown -->
        <div
            v-if="isOpen"
            class="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-border rounded-lg shadow-floating overflow-hidden"
        >
            <!-- Search -->
            <div
                v-if="searchable"
                class="p-2 border-b border-border"
            >
                <div class="flex items-center gap-2 px-2.5 py-2 bg-background rounded-control">
                    <span class="material-icons text-muted text-lg">
                        search
                    </span>

                    <input
                        v-model="search"
                        autofocus
                        type="text"
                        placeholder="Search options..."
                        class="w-full min-w-0 bg-transparent outline-none text-sm text-text placeholder:text-subtle"
                    />
                </div>
            </div>

            <!-- Options -->
            <div class="max-h-60 overflow-y-auto p-1.5">
                <button
                    v-for="option in filteredOptions"
                    :key="option.value"
                    type="button"
                    :disabled="option.disabled"
                    role="option"
                    :aria-selected="modelValue === option.value"
                    @click="selectOption(option)"
                    class="flex items-center gap-2 w-full px-3 py-2 rounded-md text-left text-sm transition-colors"
                    :class="[
                        modelValue === option.value
                            ? 'bg-primary-light text-primary-dark font-medium'
                            : 'text-text hover:bg-secondary',

                        option.disabled
                            ? 'opacity-40 cursor-not-allowed'
                            : 'cursor-pointer'
                    ]"
                >
                    <span class="flex-1 truncate">
                        {{ option.label }}
                    </span>

                    <span
                        v-if="modelValue === option.value"
                        class="material-icons text-primary text-lg"
                    >
                        check
                    </span>
                </button>

                <div
                    v-if="filteredOptions.length === 0"
                    class="px-3 py-5 text-center text-sm text-muted"
                >
                    No options found
                </div>
            </div>
        </div>

        <!-- Error / Hint -->
        <p
            v-if="!mini && error"
            class="text-xs text-danger"
        >
            {{ error }}
        </p>

        <p
            v-else-if="!mini && hint"
            class="text-xs text-muted"
        >
            {{ hint }}
        </p>
    </div>
</template>
