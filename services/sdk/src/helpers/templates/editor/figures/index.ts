import type {
  TemplateBodyFigure as IFigure,
  TemplateFilter,
} from '~/modules/templates';

import type { MdFigure } from './md';
import type { MetricFigureHelper } from './metric';
import type { TableFigureHelper } from './table';
import type { FigureOrder } from './utils';
import type { VegaFigureHelper } from './vega';
import {
  createMdFigureHelper,
  createMdFigureHelperFrom,
  mdHelperParamsToJSON,
} from './md';
import {
  createMetricFigureHelper,
  createMetricFigureHelperFrom,
  metricHelperParamsToJSON,
} from './metric';
import {
  createTableFigureHelper,
  createTableFigureHelperFrom,
  tableHelperParamsToJSON,
} from './table';
import {
  createVegaFigureHelper,
  createVegaFigureHelperFrom,
  vegaHelperParamsToJSON,
} from './vega';

export type AnyFigureHelper =
  | MdFigure
  | MetricFigureHelper
  | TableFigureHelper
  | VegaFigureHelper;

export type FigureHelperSet = Map<string, AnyFigureHelper>;

/**
 * Create a figure helper
 *
 * @param figure - The figure object
 *
 * @returns The figure helper
 */
export function createFigureHelper(
  type: AnyFigureHelper['type'],
  filters?: TemplateFilter[],
  order?: FigureOrder,
  slots?: number[]
): AnyFigureHelper {
  switch (type) {
    case 'md':
      return createMdFigureHelper(undefined, slots);

    case 'metric':
      return createMetricFigureHelper(undefined, filters, order, slots);

    case 'table':
      return createTableFigureHelper(
        undefined,
        undefined,
        undefined,
        filters,
        order,
        slots
      );

    default:
      return createVegaFigureHelper(
        type,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        filters,
        order,
        slots
      );
  }
}

/**
 * Create a figure helper from a figure object
 *
 * @param figure - The figure object
 *
 * @returns The figure helper
 */
export function createFigureHelperFrom(figure: IFigure): AnyFigureHelper {
  switch (figure.type) {
    case 'md':
      return createMdFigureHelperFrom(figure);

    case 'metric':
      return createMetricFigureHelperFrom(figure);

    case 'table':
      return createTableFigureHelperFrom(figure);

    default:
      return createVegaFigureHelperFrom(figure);
  }
}

/**
 * Create a figure object from a figure helper
 *
 * @param figure - The figure helper
 *
 * @returns The figure object
 */
export function figureHelperToJSON(figure: AnyFigureHelper): IFigure {
  let params: IFigure['params'] = {};
  switch (figure.type) {
    case 'md':
      params = mdHelperParamsToJSON((figure as MdFigure).params);
      break;

    case 'metric':
      params = metricHelperParamsToJSON((figure as MetricFigureHelper).params);
      break;

    case 'table':
      params = tableHelperParamsToJSON((figure as TableFigureHelper).params);
      break;

    default:
      params = vegaHelperParamsToJSON((figure as VegaFigureHelper).params);
      break;
  }

  return {
    data: 'data' in figure ? figure.data : undefined,
    filters: 'filters' in figure ? [...figure.filters.values()] : undefined,
    params,
    slots: [...figure.slots],
    type: figure.type,
  };
}

export function isFigureHelperMarkdown(
  figure: AnyFigureHelper
): figure is MdFigure {
  return figure.type === 'md';
}
export function isFigureHelperMetric(
  figure: AnyFigureHelper
): figure is MetricFigureHelper {
  return figure.type === 'metric';
}
export function isFigureHelperTable(
  figure: AnyFigureHelper
): figure is TableFigureHelper {
  return figure.type === 'table';
}
export function isFigureHelperVega(
  figure: AnyFigureHelper
): figure is VegaFigureHelper {
  return (
    !isFigureHelperMarkdown(figure) &&
    !isFigureHelperMetric(figure) &&
    !isFigureHelperTable(figure)
  );
}

export * from './utils';
export * from './md';
export * from './metric';
export * from './table';
export * from './vega';
