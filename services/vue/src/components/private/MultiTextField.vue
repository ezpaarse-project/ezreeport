<template>
  <div class="d-flex">
    <div v-if="prependIcon" style="width: 24px; margin-right: 1rem">
      <v-icon :icon="prependIcon" color="grey-darken-1" />
    </div>

    <div style="flex: 1">
      <v-label :text="`${label || ''} (${elements.length})`" class="mb-0" />

      <v-slide-x-transition tag="div" group>
        <v-chip
          v-for="(message, i) in errorMessages"
          :key="`err${i}`"
          :text="message"
          :prepend-icon="mdiAlertCircle"
          density="comfortable"
          variant="elevated"
          class="value-chip my-1"
          color="error"
        />
      </v-slide-x-transition>

      <v-slide-x-transition ref="scrollerRef" tag="div" group class="container">
        <v-chip
          v-for="(item, i) in elements"
          :key="item.id"
          :closable="!readonly"
          :color="
            (itemErrors.get(item.id)?.length ?? 0) > 0 ? 'error' : undefined
          "
          density="comfortable"
          class="value-chip my-1"
          @click:close="remValue(item.id)"
        >
          <span class="text-label-small text-grey mr-2">{{ i + 1 }}.</span>

          <v-text-field
            :model-value="item.value"
            :placeholder="itemPlaceholder"
            density="compact"
            variant="plain"
            hide-details
            class="mb-2"
            @update:model-value="editValue(item.id, $event)"
          />
        </v-chip>
      </v-slide-x-transition>

      <v-chip
        v-if="!readonly"
        :text="addLabel || $t('$ezreeport.addMultiValue')"
        :prepend-icon="mdiPlus"
        density="comfortable"
        variant="elevated"
        class="value-chip mt-1"
        color="green"
        @click="addValue()"
      />

      <v-combobox v-model="elements" :rules="rules" multiple class="d-none" />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { mdiAlertCircle, mdiPlus } from '@mdi/js';
  import { nanoid } from 'nanoid/non-secure';

  const modelValue = defineModel<string | string[] | undefined>({
    default: undefined,
  });

  // Component props
  const props = defineProps<{
    /** Is the field readonly */
    readonly?: boolean;
    /** Icon to prepend */
    prependIcon?: string;
    /** Label for the field */
    label?: string;
    /** Label for the add button */
    addLabel?: string;
    /** Field variant */
    variant?:
      | 'filled'
      | 'underlined'
      | 'outlined'
      | 'plain'
      | 'solo'
      | 'solo-inverted'
      | 'solo-filled';
    /** Field density */
    density?: 'default' | 'comfortable' | 'compact';
    /** Rules for the field */
    rules?: ((val: string[]) => boolean | string)[];
    /** Rules for each item */
    itemRules?: ((val: string, index: number) => boolean | string)[];
    /** Placeholder for each item */
    itemPlaceholder?: string;
    /** Maximum number of items */
    count?: number;
  }>();

  interface Element {
    id: string;
    value: string;
  }

  const rawElements = ref<Element[]>([]);

  const scrollerRef = useTemplateRef('scrollerRef');

  /** Values as an array */
  const elements = computed({
    get: () => rawElements.value,
    set: (val) => {
      rawElements.value = val;

      if (val.length === 1) {
        modelValue.value = val[0].value;
        return;
      }

      if (val.length === 0) {
        modelValue.value = undefined;
        return;
      }

      modelValue.value = [...new Set(val.map(({ value }) => value))];
    },
  });

  const containerHeight = computed(
    () => `${Math.min(props.count ?? 6, elements.value.length) * (36 + 2)}px`
  );

  const rulesErrors = computed((): string[] => {
    if (!props.rules) {
      return [];
    }

    const values = elements.value.map(({ value }) => value);

    return props.rules
      .map((rule) => rule(values) || 'Error')
      .filter((val) => val !== true);
  });

  const itemErrors = computed((): Map<string, string[]> => {
    if (!props.itemRules) {
      return new Map();
    }

    const rules = props.itemRules;

    return new Map(
      elements.value.map((item, index) => [
        item.id,
        rules
          .map((rule) => rule(item.value, index) || 'Error')
          .filter((val) => val !== true),
      ])
    );
  });

  /** Error messages using given rules */
  const errorMessages = computed(
    () =>
      new Set([...rulesErrors.value, ...[...itemErrors.value.values()].flat()])
  );

  async function scrollToBottom(): Promise<void> {
    await nextTick();
    const element = scrollerRef.value?.$el as HTMLDivElement | undefined;
    if (!element) {
      return;
    }
    element.scrollTop = element.scrollHeight;
  }

  /**
   * Add a new value
   */
  function addValue(): void {
    if (elements.value.some(({ value }) => value === '')) {
      return;
    }
    const values = [...elements.value, { id: nanoid(), value: '' }];
    elements.value = values;
    scrollToBottom();
  }

  /**
   * Remove a value
   */
  function remValue(id: string): void {
    const values = elements.value.filter(({ id: el }) => el !== id);
    elements.value = values;
  }

  /**
   * Edit a value
   */
  function editValue(id: string, newValue: string): void {
    const values = elements.value.map((el) => {
      if (el.id !== id) {
        return el;
      }
      return { ...el, value: newValue };
    });

    elements.value = values;
  }

  watch(
    () => modelValue.value,
    (val) => {
      let values: string[] = [];
      if (Array.isArray(val)) {
        values = val;
      } else if (val != null) {
        values = [val];
      }

      rawElements.value = values.map((value) => {
        const existingEl = rawElements.value.find(
          ({ value: el }) => el === value
        );
        if (existingEl) {
          return existingEl;
        }
        return { id: nanoid(), value };
      });
    },
    { immediate: true }
  );
</script>

<style lang="css" scoped>
  .container {
    height: v-bind('containerHeight');
    overflow-x: auto;
    scroll-behavior: smooth;
  }

  .value-chip {
    width: 97%;

    & :deep(.v-chip__content) {
      width: 100%;

      & > span {
        display: inline-block;
        vertical-align: bottom;
        max-width: 15rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }
</style>
