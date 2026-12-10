import type { App } from 'vue';

import type { LocalesOptions } from './locale';
import type { ErrorHandler } from './utils/errors';
import { registerComponents } from './components';
import { registerLocales } from './locale';
import { setErrorHandler } from './utils/errors';

interface Options {
  locale?: LocalesOptions;
  errorHandler?: ErrorHandler;
}

const vuePlugin = {
  install: (app: App, options: Options): void => {
    registerComponents(app);

    if (options.locale) {
      registerLocales(options.locale);
    }

    if (options.errorHandler) {
      setErrorHandler(options.errorHandler);
    }
  },
};

/**
 * Vue plugin in order to use ezREEPORT components
 */
// oxlint-disable-next-line import/no-default-export
export default vuePlugin;

export { prepareClient } from '@ezpaarse-project/ezreeport-sdk-js';
