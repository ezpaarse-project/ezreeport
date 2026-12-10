import type { Font } from 'jspdf';

import type { TemplateLocaleType } from '@ezreeport/models/templates';
import { isValid, parseISO } from '@ezreeport/dates';
import { d } from '@ezreeport/i18n';

import type { FetchResultItem } from '~/models/fetch/results';
import type { PDFReport } from '~/models/render/pdf/types';
import type { Area, Position, Size } from '~/models/render/types';
import TemplateError from '~/models/generation/errors';
import RenderError from '~/models/render/errors';

interface MetricLabel {
  text: string;
  data?: string; // Will be linked at some point
  format?: {
    type: 'date' | 'number';
    params?: string[];
  };
}

interface MetricParams {
  // Auto fields
  start: Position;
  width: number;
  height: number;
  // Figure specific
  labels?: MetricLabel[];
}

export type InputMetricParams = Omit<
  MetricParams,
  'width' | 'height' | 'start'
>;

interface MetricDefault {
  font: Font;
  fontSize: number;
}

/**
 * Format given value into date using given params
 *
 * @param origValue - The value
 * @param params - The params provided by the user
 * @param locale - The locale to use
 *
 * @returns The date as a string
 */
const formatDate = (
  origValue: FetchResultItem['value'],
  params: string[],
  locale: TemplateLocaleType
): string => {
  let value = origValue;
  if (typeof value === 'boolean') {
    throw new RenderError(
      'Expected number / string, got Boolean',
      'DataFormatError'
    );
  }

  if (typeof value === 'string') {
    const date = parseISO(value);
    if (!isValid(date)) {
      throw new RenderError(
        `Date is not in ISO format: ${origValue}`,
        'DataFormatError'
      );
    }
    value = date.getTime();
  }

  if (value === 0) {
    return '-';
  }

  return d(value, locale, params[0] || 'P');
};

/**
 * Format given value into number using given params
 *
 * @param origValue - The value
 * @param params - The params provided by the user
 * @param locale - The locale to use
 *
 * @returns The number as a string
 */
const formatNumber = (
  origValue: FetchResultItem['value'],
  params: string[],
  locale: TemplateLocaleType
): string => {
  let value = origValue;
  if (typeof value === 'string') {
    value = Number(value);
  }

  if (typeof value === 'boolean') {
    value = value ? 1 : 0;
  }

  if (Number.isNaN(value)) {
    throw new RenderError(
      `Cannot parse value into a number: ${origValue}`,
      'DataFormatError'
    );
  }

  return value.toLocaleString(locale).normalize('NFKD');
};

function formatValue(
  label: MetricLabel,
  data: FetchResultItem,
  locale: TemplateLocaleType
): string | undefined {
  let { value } = data;
  if (value == null) {
    return;
  }

  try {
    if (label?.format) {
      const formatParams = label.format.params ?? [];
      switch (label.format.type) {
        case 'date':
          value = formatDate(value, formatParams, locale);
          break;

        case 'number':
          value = formatNumber(value, formatParams, locale);
          break;

        default:
          break;
      }
    }
  } catch (error) {
    const message = `An error occurred while formatting "${label.text}" ("${value}")`;
    if (!(error instanceof Error)) {
      throw new RenderError(`${message}: ${error}`);
    }

    error.message = `${message}: ${error.message}`;
    throw error;
  }

  return `${value}`;
}

/**
 * Apply style for printing value
 *
 * @param pdf - The pdf
 * @param def - The default values of pdf
 *
 * @returns The pdf
 */
const valueStyle = (
  pdf: PDFReport['pdf'],
  def: MetricDefault
): PDFReport['pdf'] => pdf.setFontSize(21).setFont(def.font.fontName, 'bold');

/**
 * Apply style for printing key
 *
 * @param pdf - The pdf
 * @param def - The default values of pdf
 *
 * @returns The pdf
 */
const keyStyle = (
  pdf: PDFReport['pdf'],
  def: MetricDefault
): PDFReport['pdf'] =>
  pdf.setFontSize(14).setFont(def.font.fontName, def.font.fontStyle);

/**
 * Add metric figure to PDF
 *
 * @param doc - The PDF report
 * @param inputData - The data
 * @param params - Other params
 */
export const addMetricToPDF = (
  doc: PDFReport,
  data: FetchResultItem[],
  params: MetricParams
) => {
  const def: MetricDefault = {
    font: doc.pdf.getFont(),
    fontSize: doc.pdf.getFontSize(),
  };

  if ((params.labels?.length ?? 0) <= 0) {
    throw new TemplateError(
      'Metric figure must have at least one label',
      'MissingParameterError'
    );
  }

  // oxlint-disable-next-line id-length
  const margin = { key: 3, x: doc.margin.left, y: doc.margin.top };
  const cell: Size = { height: 0, width: 0 };
  // Calc size of each text + size of cell
  const metrics = (params.labels ?? [])
    .map((met) => {
      const metric = met;
      const item = data.find((itm) => itm.key === metric.text);
      if (!item) {
        return null;
      }

      const key = `${metric.text}`;
      const value = formatValue(metric, item, doc.locale);
      if (!value) {
        return null;
      }

      const sizes = {
        key: keyStyle(doc.pdf, def).getTextDimensions(key),
        value: valueStyle(doc.pdf, def).getTextDimensions(value),
      };
      cell.width = Math.max(cell.width, Math.max(sizes.key.w, sizes.value.w));
      cell.height = Math.max(
        cell.height,
        sizes.key.h + sizes.value.h + margin.key
      );

      return {
        key,
        sizes,
        value,
      };
    })
    .filter((item) => Boolean(item));

  const slots: Area[] = [];
  const cursor: Position = {
    // oxlint-disable-next-line id-length
    x: 0,
    // oxlint-disable-next-line id-length
    y: 0,
  };

  // Calc positions of cells
  const counts = {
    // At this point, we know that we'll need at least 1 column
    cols: Math.max(1, Math.floor(params.width / (cell.width + margin.x))),
    // Will be calculated later since we need cols
    rows: 0,
  };
  counts.rows = Math.ceil(metrics.length / counts.cols);

  for (let row = 0; row < counts.rows; row += 1) {
    // oxlint-disable-next-line id-length
    cursor.x = 0;

    for (let col = 0; col < counts.cols; col += 1) {
      slots.push({
        ...cell,
        // oxlint-disable-next-line id-length
        x: cursor.x,
        // oxlint-disable-next-line id-length
        y: cursor.y,
      });

      // oxlint-disable-next-line id-length
      cursor.x += cell.width + margin.x;
    }

    // oxlint-disable-next-line id-length
    cursor.y += cell.height + margin.y;
  }

  const totalSize: Size = {
    height: counts.rows * cell.height + (counts.rows - 1) * margin.y,
    width: counts.cols * cell.width + (counts.cols - 1) * margin.x,
  };

  const offset: Position = {
    // oxlint-disable-next-line id-length
    x: params.start.x + params.width / 2 - totalSize.width / 2,
    // oxlint-disable-next-line id-length
    y: params.start.y + params.height / 2 - totalSize.height / 2,
  };

  // Print data
  for (let index = 0; index < metrics.length; index += 1) {
    const { key, value, sizes } = metrics[index] ?? {};
    if (!slots[index]) {
      throw new RenderError(`slot ${index} not found`, 'SlotError');
    }

    const slot = {
      ...slots[index],
      // oxlint-disable-next-line id-length
      x: offset.x + slots[index].x,
      // oxlint-disable-next-line id-length
      y: offset.y + slots[index].y,
    };

    let yPos = slot.y + (sizes?.value.h ?? 0) - 5;
    valueStyle(doc.pdf, def).text(
      value ?? '',
      slot.x + Math.round(slot.width / 2),
      yPos,
      { align: 'center' }
    );
    yPos += (sizes?.key.h ?? 0) + margin.key;
    keyStyle(doc.pdf, def).text(
      key ?? '',
      slot.x + Math.round(slot.width / 2),
      yPos,
      {
        align: 'center',
      }
    );
  }

  // Reset colors/fonts before generating further pages
  doc.pdf
    .setFont(def.font.fontName, def.font.fontStyle)
    .setFontSize(def.fontSize);
};
