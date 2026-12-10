import type { App } from 'vue';

import EzrCronList from '~/components/public/CronList.vue';
import EzrGenerationTable from '~/components/public/GenerationTable.vue';
import EzrHealthStatus from '~/components/public/HealthStatus.vue';
import EzrTaskActivityTable from '~/components/public/TaskActivityTable.vue';
import EzrTaskCards from '~/components/public/TaskCards.vue';
import EzrTaskPresetTable from '~/components/public/TaskPresetTable.vue';
import EzrTaskTable from '~/components/public/TaskTable.vue';
import EzrTemplateTable from '~/components/public/TemplateTable.vue';
import EzrTemplateTagTable from '~/components/public/TemplateTagTable.vue';

declare module 'vue' {
  // oxlint-disable-next-line consistent-type-definitions
  export interface GlobalComponents {
    EzrCronList: typeof EzrCronList;
    EzrHealthStatus: typeof EzrHealthStatus;
    /** @deprecated use `EzrGenerationTable` */
    EzrQueueList: typeof EzrGenerationTable;
    EzrGenerationTable: typeof EzrGenerationTable;
    EzrTaskActivityTable: typeof EzrTaskActivityTable;
    EzrTaskCards: typeof EzrTaskCards;
    EzrTaskPresetTable: typeof EzrTaskPresetTable;
    EzrTaskTable: typeof EzrTaskTable;
    EzrTemplateTable: typeof EzrTemplateTable;
    EzrTemplateTagTable: typeof EzrTemplateTagTable;
  }
}

export function registerComponents(app: App): void {
  app.component('EzrCronList', EzrCronList);
  app.component('EzrHealthStatus', EzrHealthStatus);
  /** @deprecated use `EzrGenerationTable` */
  app.component('EzrQueueList', EzrGenerationTable);
  app.component('EzrGenerationTable', EzrGenerationTable);
  app.component('EzrTaskActivityTable', EzrTaskActivityTable);
  app.component('EzrTaskCards', EzrTaskCards);
  app.component('EzrTaskPresetTable', EzrTaskPresetTable);
  app.component('EzrTaskTable', EzrTaskTable);
  app.component('EzrTemplateTable', EzrTemplateTable);
  app.component('EzrTemplateTagTable', EzrTemplateTagTable);
}
