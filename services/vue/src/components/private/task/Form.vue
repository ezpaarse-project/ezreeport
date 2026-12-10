<template>
  <v-card
    :title="
      isEditing
        ? $t('$ezreeport.task.title:edit')
        : $t('$ezreeport.task.title:new')
    "
    :prepend-icon="isEditing ? mdiEmail : mdiEmailPlus"
  >
    <template #append>
      <v-alert
        :title="$t('$ezreeport.superUserMode')"
        :icon="mdiTools"
        type="warning"
        variant="tonal"
        density="compact"
      />

      <slot name="append" />
    </template>

    <template #text>
      <v-form ref="formRef" v-model="isFormValid" @submit.prevent>
        <v-row>
          <v-col>
            <v-autocomplete
              v-model="extendedId"
              :label="$t('$ezreeport.task.extended')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :items="templates"
              :return-object="false"
              :loading="loadingTemplates"
              item-value="id"
              item-title="name"
              :prepend-icon="mdiViewGrid"
              variant="underlined"
              hide-details="auto"
              required
            >
              <template v-if="extendedTemplate" #append>
                <TemplateLocaleFlag
                  v-tooltip:top="
                    $t(`$ezreeport.template.locales.${extendedTemplate.locale}`)
                  "
                  :modelValue="extendedTemplate.locale"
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
              v-if="extendedTemplate"
              :model-value="Array.from(extendedTemplate.tags.values())"
              class="ml-10 mt-2"
            />
          </v-col>
        </v-row>

        <v-row v-if="!isNamespaced && !isEditing">
          <v-col>
            <v-autocomplete
              v-model="taskNamespaceId"
              :label="$t('$ezreeport.namespace')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :items="namespaces"
              :return-object="false"
              :loading="loadingNamespaces"
              item-value="id"
              item-title="name"
              :prepend-icon="mdiFolder"
              variant="underlined"
              required
            />
          </v-col>
        </v-row>
        <v-row v-if="!isNamespaced && isEditing">
          <v-col>
            <v-text-field
              :model-value="namespace?.name || taskNamespaceId"
              :label="$t('$ezreeport.namespace')"
              :prepend-icon="mdiFolder"
              variant="plain"
              readonly
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <v-select
              v-model="recurrence"
              :label="$t('$ezreeport.task.recurrence')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :items="recurrenceOptions"
              :readonly="readonly"
              :return-object="false"
              :prepend-icon="mdiCalendarRefresh"
              variant="underlined"
              required
            />
          </v-col>

          <v-col>
            <TaskNextRunPicker
              v-model="nextRun"
              v-model:offset="recurrenceOffset"
              :recurrence="recurrence"
              :readonly="readonly"
              :rules="[
                (val) =>
                  (val && val > new Date()) ||
                  $t('$ezreeport.errors.futureDate'),
              ]"
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <v-text-field
              v-model="name"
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
            <MultiTextField
              v-model="targets"
              :label="$t('$ezreeport.task.targets')"
              :add-label="$t('$ezreeport.task.targets:add')"
              :rules="[(val) => val.length > 0 || $t('$ezreeport.required')]"
              :item-rules="[
                (val, i) =>
                  isEmail(val) || $t('$ezreeport.errors.invalidEmail', i + 1),
              ]"
              :item-placeholder="$t('$ezreeport.task.targets:hint')"
              :prepend-icon="mdiMailbox"
              variant="underlined"
              required
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <v-textarea
              v-model="description"
              :label="$t('$ezreeport.task.description')"
              :prepend-icon="mdiText"
              variant="underlined"
            />
          </v-col>
        </v-row>

        <v-divider class="mb-2" />

        <v-row :class="{ 'd-none': !extendedTemplate }">
          <v-col>
            <IndexSelector
              v-model="index"
              :readonly="readonly"
              :namespace-id="namespaceId || taskNamespaceId"
              @index:valid="
                {
                  hasIndexChanged = true;
                  refreshMapping($event);
                }
              "
            />
          </v-col>

          <v-col cols="6">
            <v-combobox
              v-model="dateField"
              :label="$t('$ezreeport.template.dateField')"
              :items="dateMapping"
              :rules="[
                (val) =>
                  !!val ||
                  !!extendedTemplate?.body.dateField ||
                  $t('$ezreeport.required'),
              ]"
              :return-object="false"
              :placeholder="extendedTemplate?.body.dateField"
              :persistent-placeholder="!!extendedTemplate?.body.dateField"
              :readonly="readonly"
              :prepend-icon="mdiCalendarSearch"
              variant="underlined"
              required
            />
          </v-col>
        </v-row>
      </v-form>

      <template v-if="extendedTemplate">
        <v-row>
          <v-col>
            <EditorFilterList
              :model-value="modelValue.template.filters"
              :readonly="readonly"
            />
          </v-col>
        </v-row>
        <v-row>
          <v-col>
            <v-card
              :title="$t('$ezreeport.template.layouts', mergedLayouts.length)"
              :loading="loadingCurrentTemplate && 'primary'"
              :prepend-icon="mdiGrid"
              variant="outlined"
            >
              <template #append>
                <v-btn
                  v-tooltip:top="$t('$ezreeport.template.editor:open')"
                  :disabled="!isValid"
                  :icon="mdiArrowExpand"
                  color="primary"
                  density="compact"
                  variant="text"
                  @click="openEditor()"
                />
              </template>

              <template #text>
                <v-row v-if="mergedLayouts.length > 0">
                  <v-col
                    v-for="(layout, index) in mergedLayouts"
                    :key="layout.id"
                    cols="12"
                    sm="4"
                    md="2"
                  >
                    <EditorPreviewLayout
                      :model-value="layout"
                      @click="openEditor(index)"
                    >
                      <template #prepend>
                        <span>{{ index + 1 }}</span>
                        <v-icon
                          v-if="layout.readonly"
                          :icon="mdiLock"
                          size="x-small"
                        />
                      </template>
                    </EditorPreviewLayout>
                  </v-col>
                </v-row>

                <v-row v-else>
                  <v-col>
                    <v-empty-state
                      :title="$t('$ezreeport.template.noTemplate')"
                      :text="$t('$ezreeport.template.noTemplate:desc')"
                      :icon="mdiGridOff"
                    >
                      <template #actions>
                        <v-btn
                          :text="$t('$ezreeport.template.editor:open')"
                          :disabled="!isValid"
                          color="primary"
                          :append-icon="mdiArrowExpand"
                          @click="openEditor()"
                        />
                      </template>
                    </v-empty-state>
                  </v-col>
                </v-row>
              </template>
            </v-card>
          </v-col>
        </v-row>
      </template>
    </template>

    <template #actions>
      <v-spacer />

      <slot name="actions" />

      <v-btn
        v-if="!readonly"
        :text="isEditing ? $t('$ezreeport.save') : $t('$ezreeport.new')"
        :append-icon="isEditing ? mdiContentSave : mdiPlus"
        :disabled="!isValid || !hasChanged"
        color="primary"
        @click="$emit('update:model-value', modelValue)"
      />
    </template>

    <v-dialog
      v-if="extendedTemplate"
      v-model="isEditorVisible"
      :disabled="!isValid"
      transition="slide-x-reverse-transition"
      fullscreen
      scrollable
    >
      <EditorTask
        v-model:index="selectedIndex"
        :model-value="modelValue.template"
        :extends="extendedTemplate.body"
        :readonly="readonly"
      >
        <template #append>
          <v-btn
            :icon="mdiClose"
            variant="text"
            density="comfortable"
            @click="closeEditor()"
          />
        </template>

        <template #actions>
          <v-btn
            v-if="readonly"
            :text="$t('$ezreeport.close')"
            :append-icon="mdiClose"
            @click="closeEditor()"
          />
          <v-btn
            v-else
            :text="$t('$ezreeport.confirm')"
            :append-icon="mdiCheck"
            color="primary"
            @click="closeEditor()"
          />
        </template>
      </EditorTask>
    </v-dialog>
  </v-card>
</template>

<script setup lang="ts">
  import type { TaskHelper } from '~sdk/helpers/tasks';
  import type { Namespace } from '~sdk/namespaces';
  import type { Template } from '~sdk/templates';
  import {
    mdiArrowExpand,
    mdiCalendarRefresh,
    mdiCalendarSearch,
    mdiCheck,
    mdiClose,
    mdiContentSave,
    mdiEmail,
    mdiEmailPlus,
    mdiFolder,
    mdiGrid,
    mdiGridOff,
    mdiLock,
    mdiMailbox,
    mdiPlus,
    mdiRename,
    mdiText,
    mdiTools,
    mdiViewGrid,
  } from '@mdi/js';
  import { getCurrentNamespaces } from '~sdk/auth';
  import {
    RECURRENCES,
    getLayoutsOfHelpers,
    hasTaskChanged,
  } from '~sdk/helpers/tasks';
  import { createTemplateHelperFrom } from '~sdk/helpers/templates';
  import { getAllTemplates, getTemplate } from '~sdk/templates';

  import { isEmail } from '~/utils/validate';

  // Components props
  const { modelValue, namespaceId } = defineProps<{
    /** Task to create/update - not using defineModel cause using refs */
    modelValue: TaskHelper;
    /** Namespace to create/edit task in */
    namespaceId?: string;
    /** Should be readonly */
    readonly?: boolean;
  }>();

  defineEmits<{
    'update:model-value': [TaskHelper];
  }>();

  // Utils composables
  const { t } = useI18n();
  const { getOptionsFromMapping, refreshMapping, updateDateField } =
    useTemplateEditor({
      // Grid: modelValue.template.grid,
      index: modelValue.template.index,
      dateField: modelValue.template.dateField,
      namespaceId,
    });

  /** Selected index */
  const selectedIndex = shallowRef(0);
  /** Is task already exists */
  const isEditing = shallowRef(Boolean(modelValue.id));
  /** Has name manually changed */
  const hasNameChanged = shallowRef(Boolean(modelValue.name));
  /** Has index manually changed */
  const hasIndexChanged = shallowRef(Boolean(modelValue.template.index));
  /** Is basic form valid */
  const isFormValid = shallowRef(false);
  /** Is editor visible */
  const isEditorVisible = shallowRef(false);
  /** Is namespace list loading */
  const loadingNamespaces = shallowRef(false);
  /** Is template list loading */
  const loadingTemplates = shallowRef(false);
  /** Is selected template loading */
  const loadingCurrentTemplate = shallowRef(false);

  /** Validate on mount */
  useTemplateVForm('formRef', { immediate: isEditing.value });

  /** Is valid */
  const isValid = computed(() => isFormValid.value);
  /** Mapping options for dateField */
  const dateMapping = computed(() => getOptionsFromMapping('date'));
  /** Has template changed since form is opened */
  const hasChanged = computed(
    () => !modelValue.id || hasTaskChanged(modelValue)
  );
  /** Name of the template */
  const name = computed({
    get: () => modelValue.name,
    set: (value) => {
      const params = modelValue;
      params.name = value;
    },
  });
  /** Index of the template */
  const index = computed({
    get: () => modelValue.template.index,
    set: (value) => {
      const { template } = modelValue;
      template.index = value;
    },
  });
  /** DateField of the template */
  const dateField = computed({
    get: () => modelValue.template.dateField,
    set: (value) => {
      const { template } = modelValue;
      updateDateField(value || '');
      template.dateField = value;
    },
  });
  /** Namespace id of the task */
  const taskNamespaceId = computed({
    get: () => modelValue.namespaceId,
    set: (value) => {
      const params = modelValue;
      params.namespaceId = value;
    },
  });
  /** Task recurrence */
  const recurrence = computed({
    get: () => modelValue.recurrence,
    set: (value) => {
      const params = modelValue;
      params.recurrence = value;
    },
  });
  /** Task recurrence offset */
  const recurrenceOffset = computed({
    get: () => modelValue.recurrenceOffset,
    set: (value) => {
      const params = modelValue;
      params.recurrenceOffset = value;
    },
  });
  /** Task targets */
  const targets = computed({
    get: () => modelValue.targets,
    set: (value) => {
      const params = modelValue;

      if (value == null) {
        params.targets = [];
      }

      let all = value;
      if (!Array.isArray(all)) {
        all = [all];
      }

      // Allow multiple mail addresses, separated by semicolon or comma
      params.targets = [
        ...new Set(
          all
            .join(';')
            .replaceAll(/[,]/g, ';')
            .split(';')
            .map((mail) => mail.trim())
        ),
      ];
    },
  });
  /** Task description */
  const description = computed({
    get: () => modelValue.description,
    set: (value) => {
      const params = modelValue;
      params.description = value;
    },
  });
  /** Task next iteration */
  const nextRun = computed({
    get: () => modelValue.nextRun,
    set: (value) => {
      const params = modelValue;
      params.nextRun = value;
    },
  });
  /** Extended id */
  const extendedId = computed({
    get: () => modelValue.extendedId,
    set: (value) => {
      const params = modelValue;
      params.extendedId = value;
    },
  });
  /** Extended template */
  const extendedTemplate = computedAsync(async () => {
    let template;

    if (!extendedId.value) {
      return template;
    }

    loadingCurrentTemplate.value = true;
    try {
      const res = await getTemplate(extendedId.value, ['tags']);
      template = createTemplateHelperFrom(res);
    } catch (error) {
      handleEzrError(t('$ezreeport.template.errors.open'), error);
    }
    loadingCurrentTemplate.value = false;

    return template;
  });
  /** Layouts merged with extended template */
  const mergedLayouts = computed(() => {
    if (!extendedTemplate.value) {
      return [];
    }

    return getLayoutsOfHelpers(
      modelValue.template,
      extendedTemplate.value.body
    );
  });
  /** Recurrence options */
  const recurrenceOptions = computed(() =>
    RECURRENCES.map((value) => ({
      title: t(`$ezreeport.task.recurrenceList.${value}`),
      value,
    }))
  );
  /** Template list */
  const templates = computedAsync(async () => {
    let items: Omit<Template, 'body'>[] = [];

    loadingTemplates.value = true;
    try {
      let meta;
      ({ items, meta } = await getAllTemplates({
        include: ['tags'],
        pagination: { count: 0, sort: 'name' },
      }));
      if (!extendedId.value) {
        extendedId.value = meta.default;
      }
    } catch (error) {
      handleEzrError(t('$ezreeport.template.errors.fetch'), error);
    }
    loadingTemplates.value = false;

    return items;
  }, []);
  /** Is form namespaced */
  const isNamespaced = computed(() => Boolean(namespaceId));
  /** Namespace list */
  const namespaces = computedAsync(async () => {
    let items: Omit<Namespace, 'fetchLogin' | 'fetchOptions'>[] = [];

    if (isNamespaced.value) {
      return items;
    }

    loadingNamespaces.value = true;
    try {
      const currentNamespaces = await getCurrentNamespaces();
      items = currentNamespaces.toSorted((namespaceA, namespaceB) =>
        namespaceA.name.localeCompare(namespaceB.name)
      );
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.fetchNamespaces'), error);
    }
    loadingNamespaces.value = false;

    return items;
  }, []);
  /** Current namespace */
  const namespace = computed(() =>
    namespaces.value.find((nsp) => nsp.id === taskNamespaceId.value)
  );

  function regenerateName(): void {
    if (hasNameChanged.value || !extendedTemplate.value) {
      return;
    }
    const rec = t(`$ezreeport.task.recurrenceList.${recurrence.value}`);
    name.value = `${extendedTemplate.value.name} ${rec.toLocaleLowerCase()}`;
  }

  function applyIndexFromTemplate(): void {
    if (hasIndexChanged.value || !extendedTemplate.value) {
      return;
    }
    index.value = extendedTemplate.value.body.index || '';
  }

  function openEditor(layoutIndex = 0): void {
    if (!isValid.value) {
      return;
    }

    selectedIndex.value = layoutIndex;
    isEditorVisible.value = true;
  }

  function closeEditor(): void {
    isEditorVisible.value = false;
  }

  watch(extendedTemplate, () => applyIndexFromTemplate);
  watch([extendedTemplate, recurrence], () => regenerateName());
</script>
