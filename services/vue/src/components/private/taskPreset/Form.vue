<template>
  <v-card
    :title="
      modelValue?.id
        ? $t('$ezreeport.task-preset.title:edit')
        : $t('$ezreeport.task-preset.title:new')
    "
    :prepend-icon="modelValue?.id ? mdiFile : mdiFilePlus"
  >
    <template #append>
      <slot name="append" />
    </template>

    <template #text>
      <v-form ref="formRef" v-model="isValid" @submit.prevent>
        <v-row>
          <v-col>
            <v-autocomplete
              v-model="preset.templateId"
              :label="$t('$ezreeport.template.title')"
              :items="templates"
              :readonly="readonly"
              :return-object="false"
              :loading="loadingTemplates"
              item-value="id"
              item-title="name"
              :prepend-icon="mdiViewGrid"
              variant="underlined"
              hide-details
              @update:model-value="onTemplateChange($event)"
            >
              <template v-if="currentTemplate" #append>
                <TemplateLocaleFlag
                  v-tooltip:top="
                    $t(`$ezreeport.template.locales.${currentTemplate.locale}`)
                  "
                  :modelValue="currentTemplate.locale"
                />
              </template>

              <template #item="{ item, props: listItem }">
                <v-list-item :title="item.name" lines="two" v-bind="listItem">
                  <template #subtitle>
                    <TemplateTagView :model-value="item.tags ?? []" />
                  </template>

                  <template #append>
                    <TemplateLocaleFlag
                      v-tooltip:left="
                        $t(`$ezreeport.template.locales.${item.locale}`)
                      "
                      :modelValue="item.locale"
                    />
                  </template>
                </v-list-item>
              </template>
            </v-autocomplete>

            <TemplateTagView
              v-if="currentTemplate"
              :model-value="currentTemplate.tags ?? []"
              class="ml-10 mt-2"
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <v-text-field
              v-model="preset.name"
              :label="$t('$ezreeport.name')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :readonly="readonly"
              :prepend-icon="mdiRename"
              variant="underlined"
              required
              @update:model-value="hasNameChanged = true"
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <v-select
              v-model="preset.recurrence"
              :label="$t('$ezreeport.task.recurrence')"
              :items="recurrences"
              :readonly="readonly"
              :prepend-icon="mdiCalendarRefresh"
              variant="underlined"
              required
              @update:model-value="onRecurrenceChange()"
            />
          </v-col>

          <v-col>
            <TaskNextRunPicker
              v-model:offset="preset.recurrenceOffset"
              :recurrence="preset.recurrence"
              :readonly="readonly"
            />
          </v-col>
        </v-row>

        <v-divider class="mb-2" />

        <v-row>
          <v-col cols="6">
            <IndexSelector
              v-model="fetchOptions.index"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :readonly="readonly"
              required
              @index:valid="refreshMapping($event)"
            />
          </v-col>

          <v-col cols="6">
            <v-combobox
              v-model="fetchOptions.dateField"
              :label="$t('$ezreeport.template.dateField')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :items="dateMapping"
              :readonly="readonly"
              :return-object="false"
              :prepend-icon="mdiCalendarSearch"
              variant="underlined"
              required
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <EditorFilterList v-model="filters" />
          </v-col>
        </v-row>
      </v-form>
    </template>

    <template #actions>
      <v-spacer />

      <slot name="actions" />

      <v-btn
        v-if="!readonly"
        :text="modelValue?.id ? $t('$ezreeport.save') : $t('$ezreeport.new')"
        :append-icon="modelValue?.id ? mdiPencil : mdiPlus"
        :disabled="!isValid"
        color="primary"
        @click="save()"
      />
    </template>
  </v-card>
</template>

<script setup lang="ts">
  import type { InputTaskPreset, TaskPreset } from '~sdk/task-presets';
  import type { Template } from '~sdk/templates';
  import {
    mdiCalendarRefresh,
    mdiCalendarSearch,
    mdiFile,
    mdiFilePlus,
    mdiPencil,
    mdiPlus,
    mdiRename,
    mdiViewGrid,
  } from '@mdi/js';
  import { RECURRENCES } from '~sdk/helpers/tasks';
  import { createTaskPreset, upsertTaskPreset } from '~sdk/task-presets';
  import { getAllTemplates, getTemplate } from '~sdk/templates';

  const modelValue = defineModel<TaskPreset | undefined>();

  // Components props
  defineProps<{
    readonly?: boolean;
  }>();

  // Utils composables
  const { t } = useI18n();
  const { getOptionsFromMapping, refreshMapping } = useTemplateEditor();

  /** Is basic form valid */
  const isValid = shallowRef(false);
  /** Has name manually changed */
  const hasNameChanged = shallowRef(false);
  /** Is template list loading */
  const loadingTemplates = shallowRef(false);
  /** Preset to edit */
  const { cloned: preset } = useCloned<InputTaskPreset>(
    modelValue.value ?? {
      fetchOptions: {},
      hidden: false,
      name: '',
      recurrence: 'MONTHLY',
      recurrenceOffset: {},
      templateId: '',
    }
  );

  /** Validate on mount */
  useTemplateVForm('formRef', { immediate: Boolean(modelValue.value?.id) });

  /** Mapping options for dateField */
  const dateMapping = computed(() => getOptionsFromMapping('date'));
  /** Fetch Options */
  const fetchOptions = computed({
    get: () => preset.value.fetchOptions ?? {},
    set: (val) => {
      preset.value.fetchOptions = val;
    },
  });
  /** Filters of task */
  const filters = computed({
    get: () =>
      new Map((fetchOptions.value.filters ?? []).map((fil) => [fil.name, fil])),
    set: (value) => {
      if (!value) {
        fetchOptions.value.filters = undefined;
        return;
      }

      const values = [...value.values()];
      fetchOptions.value.filters = values;
    },
  });
  /** Templates list */
  const templates = computedAsync(async () => {
    let items: Omit<Template, 'body'>[] = [];

    loadingTemplates.value = true;
    try {
      let meta;
      ({ items, meta } = await getAllTemplates({
        include: ['tags'],
        pagination: { count: 0, sort: 'name' },
      }));
      templates.value = items;

      if (!preset.value.templateId) {
        preset.value.templateId = meta.default;
      }
    } catch (error) {
      handleEzrError(t('$ezreeport.templates.errors.fetch'), error);
    }
    loadingTemplates.value = false;

    return items;
  }, []);
  /** Current template */
  const currentTemplate = computed(() =>
    templates.value.find((template) => template.id === preset.value.templateId)
  );
  /** Recurrence options */
  const recurrences = computed(() =>
    RECURRENCES.map((value) => ({
      title: t(`$ezreeport.task.recurrenceList.${value}`),
      value,
    }))
  );

  function regenerateName(): void {
    if (modelValue.value?.name || hasNameChanged.value) {
      return;
    }
    const recurrence = t(
      `$ezreeport.task.recurrenceList.${preset.value.recurrence}`
    );
    preset.value.name = `${currentTemplate.value?.name} ${recurrence.toLocaleLowerCase()}`;
  }

  function onRecurrenceChange(): void {
    preset.value.recurrenceOffset = {};
    regenerateName();
  }

  async function onTemplateChange(id: string): Promise<void> {
    try {
      const template = await getTemplate(id);

      preset.value.fetchOptions = {
        dateField: template.body.dateField,
        index: template.body.index || '',
      };
      regenerateName();
    } catch (error) {
      handleEzrError(t('$ezreeport.templates.errors.open'), error);
    }
  }

  async function save(): Promise<void> {
    try {
      const body = {
        ...preset.value,
        // Remove readonly properties
        id: undefined,
        createdAt: undefined,
        updatedAt: undefined,
        template: undefined,
      };

      if (modelValue.value?.id) {
        modelValue.value = await upsertTaskPreset({
          ...body,
          id: modelValue.value.id,
        });
      } else {
        modelValue.value = await createTaskPreset(body);
      }
    } catch (error) {
      const msg = modelValue.value?.id
        ? t('$ezreeport.task-preset.errors.edit')
        : t('$ezreeport.task-preset.errors.create');
      handleEzrError(msg, error);
    }
  }
</script>
