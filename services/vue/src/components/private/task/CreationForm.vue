<template>
  <v-card :title="$t('$ezreeport.task.title:new')" :prepend-icon="mdiEmailPlus">
    <template #append>
      <slot name="append" />
    </template>

    <template #text>
      <v-form ref="formRef" v-model="isValid" @submit.prevent>
        <v-row>
          <v-col>
            <v-autocomplete
              v-model="currentPreset"
              :label="$t('$ezreeport.task-preset.title')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :items="presets"
              :return-object="true"
              :loading="loadingPresets"
              item-value="id"
              item-title="name"
              :prepend-icon="mdiFile"
              variant="underlined"
              hide-details="auto"
              required
              @update:model-value="onPresetChange($event)"
            >
              <template v-if="currentPreset" #append>
                <TemplateLocaleFlag
                  v-if="currentPreset?.template?.locale"
                  v-tooltip:top="
                    $t(
                      `$ezreeport.template.locales.${currentPreset.template?.locale}`
                    )
                  "
                  :modelValue="currentPreset.template?.locale"
                />
              </template>

              <template #item="{ item, props: listItem }">
                <v-list-item :title="item.name" lines="two" v-bind="listItem">
                  <template #subtitle>
                    <div class="d-flex align-center ga-1">
                      <v-chip
                        :text="
                          $t(
                            `$ezreeport.task.recurrenceList.${item.recurrence}`
                          )
                        "
                        color="primary"
                        variant="outlined"
                        size="small"
                      />

                      <TemplateTagView
                        :model-value="item.template?.tags ?? []"
                      />
                    </div>
                  </template>

                  <template #append>
                    <TemplateLocaleFlag
                      v-if="item?.template?.locale"
                      v-tooltip:right="
                        $t(
                          `$ezreeport.template.locales.${item.template?.locale}`
                        )
                      "
                      :modelValue="item.template?.locale"
                    />
                  </template>
                </v-list-item>
              </template>
            </v-autocomplete>

            <div
              v-if="currentPreset"
              class="d-flex align-center ga-1 ml-10 mt-2"
            >
              <v-chip
                :text="
                  $t(
                    `$ezreeport.task.recurrenceList.${currentPreset.recurrence}`
                  )
                "
                color="primary"
                variant="outlined"
                size="small"
              />

              <TemplateTagView
                :model-value="currentPreset.template?.tags ?? []"
              />
            </div>
          </v-col>
        </v-row>

        <v-row v-if="!isNamespaced">
          <v-col>
            <v-autocomplete
              v-model="data.namespaceId"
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

        <v-row>
          <v-col>
            <v-text-field
              v-model="data.name"
              :label="$t('$ezreeport.name')"
              :rules="[(val) => !!val || $t('$ezreeport.required')]"
              :prepend-icon="mdiRename"
              variant="underlined"
              required
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <MultiTextField
              :model-value="data.targets"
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
              @update:model-value="onTargetUpdated($event)"
            />
          </v-col>
        </v-row>

        <v-row>
          <v-col>
            <v-textarea
              v-model="data.description"
              :label="$t('$ezreeport.task.description')"
              :prepend-icon="mdiText"
              variant="underlined"
            />
          </v-col>
        </v-row>

        <v-expansion-panels class="mt-4">
          <v-expansion-panel eager>
            <template #title>
              <v-icon start :icon="mdiTools" />

              {{ $t('$ezreeport.advanced') }}
            </template>

            <template #text>
              <IndexSelector
                v-model="data.index"
                :namespace-id="data.namespaceId"
                :rules="[(val) => !!val || $t('$ezreeport.required')]"
                required
                @index:valid="refreshMapping($event)"
              />

              <EditorFilterList v-model="filters" />

              <v-btn
                v-if="showAdvanced"
                v-tooltip:top="$t('$ezreeport.superUserMode:tooltip')"
                :text="$t('$ezreeport.superUserMode')"
                :prepend-icon="mdiTools"
                :append-icon="mdiTools"
                color="warning"
                variant="flat"
                block
                class="mt-4"
                @click="emit('open:advanced', { data, preset: currentPreset })"
              />
            </template>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-form>
    </template>

    <template #actions>
      <v-spacer />

      <slot name="actions" />

      <v-btn
        :text="$t('$ezreeport.new')"
        :disabled="!isValid"
        :append-icon="mdiPlus"
        color="primary"
        @click="save()"
      />
    </template>
  </v-card>
</template>

<script setup lang="ts">
  import type { Namespace } from '~sdk/namespaces';
  import type { AdditionalDataForPreset, TaskPreset } from '~sdk/task-presets';
  import type { Task } from '~sdk/tasks';
  import {
    mdiEmailPlus,
    mdiFile,
    mdiFolder,
    mdiMailbox,
    mdiPlus,
    mdiRename,
    mdiText,
    mdiTools,
  } from '@mdi/js';
  import { getCurrentNamespaces } from '~sdk/auth';
  import { createTaskFromPreset, getAllTaskPresets } from '~sdk/task-presets';

  import { isEmail } from '~/utils/validate';

  // Component props
  const props = defineProps<{
    /** Namespace to create task in */
    namespaceId?: string;
    /** Should show advanced button */
    showAdvanced?: boolean;
  }>();

  // Component events
  const emit = defineEmits<{
    /** Updated task */
    (event: 'update:modelValue', value: Task): void;
    /** Asked to open task in advanced form */
    (
      event: 'open:advanced',
      value: { data: AdditionalDataForPreset; preset?: TaskPreset }
    ): void;
  }>();

  // Utils composables
  const { t } = useI18n();
  const { refreshMapping } = useTemplateEditor({
    namespaceId: props.namespaceId,
  });

  /** Is basic form valid */
  const isValid = shallowRef(false);
  /** Task to create */
  const data = ref<AdditionalDataForPreset>({
    description: '',
    filters: undefined,
    index: '',
    name: '',
    namespaceId: props?.namespaceId ?? '',
    targets: [],
  });
  /** Is preset list loading */
  const loadingPresets = shallowRef(false);
  /** Current preset selected */
  const currentPreset = ref<TaskPreset | undefined>();
  /** Is namespace list loading */
  const loadingNamespaces = shallowRef(false);
  /** Has name manually changed */
  const hasNameChanged = shallowRef(false);

  /** Filters of task */
  const filters = computed({
    get: () =>
      new Map(
        (
          data.value.filters ??
          currentPreset?.value?.fetchOptions?.filters ??
          []
        ).map((fil) => [fil.name, fil])
      ),
    set: (value) => {
      if (!value) {
        data.value.filters = undefined;
        return;
      }

      const values = [...value.values()];
      data.value.filters = values;
    },
  });
  /** Preset list */
  const presets = computedAsync(async () => {
    let items: TaskPreset[] = [];

    loadingPresets.value = true;
    try {
      ({ items } = await getAllTaskPresets({
        include: ['template.tags', 'template.locale'],
        pagination: { count: 0, sort: 'name' },
      }));
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.fetchPresets'), error);
    }
    loadingPresets.value = false;

    return items;
  }, []);
  /** Is form namespaced */
  const isNamespaced = computed(() => Boolean(props.namespaceId));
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

  function onPresetChange(preset: TaskPreset | undefined): void {
    data.value.index = preset?.fetchOptions?.index || '';

    if (!hasNameChanged.value) {
      data.value.name = preset?.name || '';
    }
  }

  function onTargetUpdated(targets: string | string[] | undefined): void {
    if (targets == null) {
      data.value.targets = [];
      return;
    }

    let allTargets = targets;
    if (!Array.isArray(allTargets)) {
      allTargets = [allTargets];
    }

    // Allow multiple mail addresses, separated by semicolon or comma
    data.value.targets = [
      ...new Set(
        allTargets
          .join(';')
          .replaceAll(/[,]/g, ';')
          .split(';')
          .map((mail) => mail.trim())
      ),
    ];
  }

  async function save(): Promise<void> {
    if (!currentPreset.value) {
      return;
    }

    try {
      const result = await createTaskFromPreset(
        currentPreset.value,
        data.value
      );

      emit('update:modelValue', result);
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'statusCode' in error &&
        error.statusCode === 409
      ) {
        handleEzrError(t('$ezreeport.task.errors.create:duplicate'), error);
        return;
      }
      handleEzrError(t('$ezreeport.task.errors.create:preset'), error);
    }
  }
</script>
