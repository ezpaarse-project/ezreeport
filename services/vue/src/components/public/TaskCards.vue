<template>
  <v-data-iterator
    :items="tasks"
    items-per-page="0"
    show-select
    return-object
    item-value="id"
  >
    <template #header>
      <v-toolbar :title="title" color="transparent" density="comfortable">
        <template v-if="$slots.prepend" #prepend>
          <slot name="prepend" />
        </template>

        <template v-if="$slots.title" #title>
          <slot name="title" :title="title" />
        </template>

        <template #append>
          <v-btn
            v-if="availableActions.create"
            :text="$t('$ezreeport.new')"
            variant="tonal"
            color="green"
            :prepend-icon="mdiPlus"
            class="ml-2"
            @click="openForm()"
          />

          <v-btn
            :text="$t('$ezreeport.refresh')"
            :loading="loading"
            variant="tonal"
            color="primary"
            :prepend-icon="mdiRefresh"
            class="ml-2"
            @click="refresh"
          />

          <v-badge
            :model-value="filterCount > 0"
            :content="filterCount"
            color="primary"
            offset-x="10"
          >
            <v-btn
              :text="$t('$ezreeport.api-filters.button')"
              :prepend-icon="mdiFilter"
              variant="tonal"
              color="primary"
              class="ml-2"
              @click="isFiltersPanelOpen = true"
            />
          </v-badge>

          <v-text-field
            v-model="filters.query"
            :placeholder="$t('$ezreeport.search')"
            :append-inner-icon="mdiMagnify"
            variant="outlined"
            density="compact"
            width="200"
            hide-details
            class="ml-2"
          />
        </template>
      </v-toolbar>

      <v-tabs
        v-model="currentFilterTab"
        :items="filterTabs"
        color="primary"
        @update:model-value="onTabChange(`${$event}`)"
      >
        <template v-slot:tab="{ item }">
          <v-divider v-if="'separator' in item" vertical class="mx-2" />
          <v-tab v-else :text="item.text" :value="item.value" />
        </template>
      </v-tabs>
    </template>

    <template #default="{ items }">
      <v-container fluid>
        <v-row class="mt-1">
          <v-col
            v-for="{ raw: task } in items"
            :key="task.id"
            cols="12"
            sm="6"
            md="4"
          >
            <TaskCard :model-value="task">
              <template #actions>
                <v-switch
                  :model-value="task.enabled"
                  :label="
                    task.enabled
                      ? $t('$ezreeport.task.enabled')
                      : $t('$ezreeport.task.disabled')
                  "
                  :disabled="
                    !availableActions.state || task.targets.length <= 0
                  "
                  :loading="loading"
                  density="comfortable"
                  color="primary"
                  hide-details
                  class="ml-1"
                  @update:model-value="toggleItemState(task)"
                />

                <v-spacer />

                <v-menu>
                  <template #activator="{ props: menu }">
                    <v-btn
                      :icon="mdiCog"
                      variant="plain"
                      density="comfortable"
                      v-bind="menu"
                    />
                  </template>

                  <v-list>
                    <v-list-item
                      :title="$t('$ezreeport.task.generate')"
                      :disabled="!availableActions.generate"
                      :prepend-icon="mdiEmailFast"
                      @click="openGeneration(task)"
                    />

                    <v-list-item
                      :title="$t('$ezreeport.duplicate')"
                      :disabled="!availableActions.create"
                      :prepend-icon="mdiContentCopy"
                      @click="openCopyForm(task)"
                    />

                    <v-divider />

                    <v-list-item
                      :title="$t('$ezreeport.edit')"
                      :disabled="!availableActions.update"
                      :prepend-icon="mdiPencil"
                      @click="openForm(task)"
                    />

                    <v-list-item
                      :title="$t('$ezreeport.delete')"
                      :disabled="!availableActions.delete"
                      :prepend-icon="mdiDelete"
                      @click="deleteItem(task)"
                    />
                  </v-list>
                </v-menu>
              </template>
            </TaskCard>
          </v-col>
        </v-row>
      </v-container>
    </template>

    <template #no-data>
      <v-empty-state
        :title="$t('$ezreeport.task.noList')"
        :text="$t('$ezreeport.task.noList:desc')"
        :icon="mdiEmailOff"
      >
        <template #actions>
          <v-btn
            v-if="availableActions.create"
            :text="$t('$ezreeport.new')"
            color="green"
            :append-icon="mdiPlus"
            @click="openForm()"
          />
        </template>
      </v-empty-state>
    </template>
  </v-data-iterator>

  <TaskApiFiltersPanel
    v-model="isFiltersPanelOpen"
    v-model:filters="filters"
    :tags="allTags"
    @reset:filters="filters = { namespaceId: props.namespaceId }"
  />

  <v-dialog
    v-model="isFormOpen"
    :width="advancedTask ? '75%' : '50%'"
    scrollable
    @update:model-value="$event || refresh()"
  >
    <template #default>
      <TaskGenerationForm v-if="generatedTask" :model-value="generatedTask">
        <template #actions>
          <v-btn :text="$t('$ezreeport.cancel')" @click="closeForm()" />
        </template>
      </TaskGenerationForm>

      <TaskForm
        v-else-if="advancedTask"
        v-model="advancedTask"
        :namespace-id="namespaceId"
        @update:model-value="onAdvancedSave($event)"
      >
        <template #actions>
          <v-btn :text="$t('$ezreeport.cancel')" @click="closeForm()" />
        </template>
      </TaskForm>

      <TaskEditionForm
        v-else-if="updatedTask"
        :model-value="updatedTask"
        show-advanced
        @update:model-value="closeForm()"
        @open:advanced="
          openAdvancedForm({ update: { data: $event, raw: updatedTask } })
        "
      >
        <template #actions>
          <v-btn :text="$t('$ezreeport.cancel')" @click="closeForm()" />
        </template>
      </TaskEditionForm>

      <TaskCreationForm
        v-else
        :namespace-id="namespaceId"
        show-advanced
        @update:model-value="closeForm()"
        @open:advanced="openAdvancedForm({ create: $event })"
      >
        <template #actions>
          <v-btn :text="$t('$ezreeport.cancel')" @click="closeForm()" />
        </template>
      </TaskCreationForm>
    </template>
  </v-dialog>
</template>

<script setup lang="ts">
  import type { TaskHelper } from '~sdk/helpers/tasks';
  import type { AdditionalDataForPreset, TaskPreset } from '~sdk/task-presets';
  import type { InputTask, Task } from '~sdk/tasks';
  import type { TemplateTag } from '~sdk/template-tags';
  import {
    mdiCog,
    mdiContentCopy,
    mdiDelete,
    mdiEmailFast,
    mdiEmailOff,
    mdiFilter,
    mdiMagnify,
    mdiPencil,
    mdiPlus,
    mdiRefresh,
  } from '@mdi/js';
  import { generateAndListenReportOfTask } from '~sdk/helpers/generations';
  import { hasPermission, refreshPermissions } from '~sdk/helpers/permissions';
  import {
    RECURRENCES,
    changeTaskEnableState,
    createTaskBodyHelper,
    createTaskHelper,
    createTaskHelperFrom,
    isRecurrence,
    taskHelperToJSON,
  } from '~sdk/helpers/tasks';
  import {
    createTask,
    deleteTask,
    getAllTasks,
    getTask,
    upsertTask,
  } from '~sdk/tasks';

  // Components props
  const props = defineProps<{
    namespaceId: string;
    titlePrefix?: string;
  }>();

  // Utils composable
  const { t } = useI18n();

  const arePermissionsReady = shallowRef(false);
  const updatedTask = ref<Task | undefined>();
  const generatedTask = ref<Omit<Task, 'template'> | undefined>();
  const isFormOpen = shallowRef(false);
  const advancedTask = ref<TaskHelper | undefined>();
  const currentFilterTab = shallowRef('all');
  const isFiltersPanelOpen = shallowRef(false);
  const tagMap = ref(new Map<string, TemplateTag>());

  /** List of tasks */
  const {
    total,
    refresh,
    loading,
    filters,
    items: tasks,
  } = useServerSidePagination((params) => getAllTasks(params), {
    filters: { namespaceId: props.namespaceId },
    include: ['extends.tags', 'extends.locale'],
    itemsPerPage: 0,
    sortBy: 'name',
  });

  const title = computed(
    () =>
      `${props.titlePrefix || ''}${t('$ezreeport.task.title:list', total.value)}`
  );

  const availableActions = computed(() => {
    if (!arePermissionsReady.value) {
      return {};
    }
    return {
      create: hasPermission(createTask),
      delete: hasPermission(deleteTask),
      generate: hasPermission(generateAndListenReportOfTask),
      state: hasPermission(changeTaskEnableState),
      update: hasPermission(upsertTask),
    };
  });

  const allTags = computed(() => [...tagMap.value.values()]);

  const filterCount = computed(
    () =>
      Object.entries(filters.value).filter(([, val]) => Boolean(val)).length - 1
  );

  const filterTabs = computed(() => [
    { text: t('$ezreeport.all'), value: 'all' },
    { separator: true },
    ...RECURRENCES.map((value) => ({
      text: t(`$ezreeport.task.recurrenceList.${value}`),
      value,
    })),
    { separator: true },
  ]);

  function onTabChange(tab: string): void {
    filters.value.recurrence = isRecurrence(tab) ? tab : undefined;
  }

  async function openForm(task?: Omit<Task, 'template'>): Promise<void> {
    try {
      advancedTask.value = undefined;
      generatedTask.value = undefined;
      updatedTask.value = task && (await getTask(task, ['extends.locale']));

      isFormOpen.value = true;
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.open'), error);
    }
  }

  async function openCopyForm(task: Omit<Task, 'template'>): Promise<void> {
    try {
      const base = await getTask(task);

      advancedTask.value = undefined;
      generatedTask.value = undefined;
      updatedTask.value = {
        ...base,
        id: '',
        name: `${base.name} (copy)`,
      };

      isFormOpen.value = true;
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.open'), error);
    }
  }

  function openGeneration(task: Omit<Task, 'template'>): void {
    try {
      advancedTask.value = undefined;
      generatedTask.value = task;
      updatedTask.value = undefined;

      isFormOpen.value = true;
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.open'), error);
    }
  }

  /** Type to hold data from others forms */
  interface AdvancedFormCurrent {
    create?: {
      data: AdditionalDataForPreset;
      preset?: TaskPreset;
    };
    update?: {
      data: InputTask;
      raw: Task;
    };
  }

  function openAdvancedForm(current?: AdvancedFormCurrent): void {
    try {
      let value: TaskHelper;

      if (current?.update) {
        const { data, raw } = current.update;

        value = createTaskHelperFrom({
          createdAt: raw.createdAt,
          id: raw.id,
          ...data,
        });
      } else if (current?.create) {
        const { data, preset } = current.create;

        const template = createTaskBodyHelper(
          data.index || preset?.fetchOptions?.index,
          preset?.fetchOptions?.dateField,
          undefined,
          data.filters
        );

        value = createTaskHelper(
          data.name,
          data.description,
          data.namespaceId,
          preset?.templateId,
          template,
          data.targets,
          preset?.recurrence
        );
      } else {
        value = createTaskHelper();
      }

      isFormOpen.value = false;
      setTimeout(() => {
        updatedTask.value = undefined;
        generatedTask.value = undefined;
        advancedTask.value = value;

        isFormOpen.value = true;
      }, 250);
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.open'), error);
    }
  }

  function closeForm(): void {
    isFormOpen.value = false;
    refresh();
  }

  async function toggleItemState(task: Omit<Task, 'template'>): Promise<void> {
    try {
      await changeTaskEnableState(task, !task.enabled);
      refresh();
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.edit'), error);
    }
  }

  async function deleteItem(task: Omit<Task, 'template'>): Promise<void> {
    // TODO: show warning
    try {
      await deleteTask(task);
      refresh();
    } catch (error) {
      handleEzrError(t('$ezreeport.task.errors.delete'), error);
    }
  }

  async function onAdvancedSave(task: TaskHelper): Promise<void> {
    try {
      let result;
      const data = taskHelperToJSON(task);
      if (task.id) {
        result = await upsertTask({ ...data, id: task.id });
      } else {
        result = await createTask(data);
      }
      openAdvancedForm({
        update: {
          data,
          raw: result,
        },
      });
    } catch (error) {
      const msg = task.id
        ? t('$ezreeport.task.errors.edit')
        : t('$ezreeport.task.errors.create');
      handleEzrError(msg, error);
    }
  }

  watch(tasks, () => {
    const entries = [
      ...tagMap.value,
      ...tasks.value.flatMap((task) =>
        (task.extends?.tags ?? []).map((tag): [string, TemplateTag] => [
          tag.name,
          tag,
        ])
      ),
    ];

    tagMap.value = new Map(entries);
  });

  // oxlint-disable-next-line promise/catch-or-return, promise/prefer-await-to-then, promise/always-return, prefer-top-level-await
  refreshPermissions().then(() => {
    arePermissionsReady.value = true;
  });
</script>
