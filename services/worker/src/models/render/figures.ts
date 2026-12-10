import type { Mark } from 'vega-lite/types_unstable/mark.js';
import { merge } from 'lodash';

import type { RecurrenceType } from '@ezreeport/models/recurrence';
import type { FigureType } from '@ezreeport/models/templates';
import { t } from '@ezreeport/i18n';

import type { FetchResultItem } from '~/models/fetch/results';
import type { PDFReport } from '~/models/render/pdf/types';
import type { Area } from '~/models/render/types';

import RenderError from './errors';
import { getIconAsset } from './pdf';
import { addMdToPDF } from './pdf/markdown';
import { addMetricToPDF } from './pdf/metrics';
import { addTableToPDF } from './pdf/table';
import { createVegaView, parseTitle } from './vega';
import { createVegaLSpec } from './vega/specs';

type RenderFigureFnc = (params: {
  /**
   * The report document
   */
  doc: PDFReport;
  /**
   * The color map keeping track of used colors
   */
  colorMap: Map<string, string>;
  /**
   * The figure
   */
  figure: FigureType;
  /**
   * Page's viewport
   */
  viewport: Area;
  /**
   * Current slot
   */
  slot: Area;
  /**
   * Data to render
   */
  data: FetchResultItem[];
  /**
   * Recurrence of the report
   */
  recurrence: RecurrenceType;
  order?: 'asc' | 'desc';
}) => Promise<void>;

/**
 * Render a table
 *
 * @param params
 */
const renderTable: RenderFigureFnc = async (params) => {
  const { doc, figure, viewport, slot, data } = params;

  const margin: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>> =
    {};
  figure.params.tableWidth = slot.width;

  figure.params.startY = slot.y;
  if (slot.x !== viewport.x) {
    margin.left = slot.x;
  }

  figure.params.maxHeight = slot.height;

  await addTableToPDF(doc, data, merge({}, figure.params, { margin }));
};

/**
 * Render a markdown
 *
 * @param params
 */
const renderMarkdown: RenderFigureFnc = async (params) => {
  const { doc, figure, slot, data } = params;

  if (!data.toString) {
    throw new RenderError(
      'Provided data is not string compatible',
      'DataTypeError'
    );
  }

  await addMdToPDF(doc, data.toString(), {
    ...figure.params,
    height: slot.height,
    start: {
      // oxlint-disable-next-line id-length
      x: slot.x,
      // oxlint-disable-next-line id-length
      y: slot.y,
    },
    width: slot.width,
  });
};

/**
 * Render metrics
 *
 * @param params
 */
const renderMetrics: RenderFigureFnc = (params) => {
  const { doc, figure, slot, data } = params;

  addMetricToPDF(doc, data, {
    ...figure.params,
    height: slot.height,
    start: {
      // oxlint-disable-next-line id-length
      x: slot.x,
      // oxlint-disable-next-line id-length
      y: slot.y,
    },
    width: slot.width,
  });

  return Promise.resolve();
};

/**
 * Render a empty vega figure
 *
 * @param params
 */
const renderEmptyVegaChart: RenderFigureFnc = (params) => {
  const { doc, slot } = params;

  const center = {
    x: slot.x + slot.width / 2,
    y: slot.y + slot.height / 2,
  };

  const icon = getIconAsset('file-hidden');

  // Keep icon size between 32px and 128px
  const iconSize = icon ? Math.min(Math.max(slot.height / 4, 32), 128) : 0;
  // Keep text size between 12pt and 24pt
  const textSize = Math.min(Math.max(slot.height / 25, 12), 24);

  const cursor = {
    x: center.x,
    y: center.y - (iconSize + textSize) / 2,
  };

  if (icon) {
    doc.pdf.addImage({
      height: iconSize,
      imageData: icon.data,
      width: iconSize,
      x: cursor.x - iconSize / 2,
      y: cursor.y,
    });

    cursor.y += iconSize;
  }

  const text = t('report.figures.empty', doc.locale);

  const fontSize = doc.pdf.getFontSize();
  doc.pdf.setFontSize(textSize);

  const { h: height, w: width } = doc.pdf.getTextDimensions(text, {
    maxWidth: slot.width,
  });

  doc.pdf.text(text, cursor.x - width / 2, cursor.y + height, {
    maxWidth: slot.width,
  });

  doc.pdf.setFontSize(fontSize);
  return Promise.resolve();
};

/**
 * Render a table
 *
 * @param params
 */
const renderVegaChart: RenderFigureFnc = async (params) => {
  const { doc, colorMap, figure, slot, data, recurrence } = params;

  // Figure title
  const { title: vegaTitle, ...figParams } = figure.params;
  if (vegaTitle) {
    const fontSize = doc.pdf.getFontSize();
    const font = doc.pdf.getFont();

    const text = parseTitle(vegaTitle, data);

    doc.pdf.setFont(doc.fontFamily, 'bold').setFontSize(10);

    const { h: height } = doc.pdf.getTextDimensions(
      Array.isArray(text) ? text.join('\n') : text,
      { maxWidth: slot.width }
    );

    doc.pdf
      .text(text, slot.x, slot.y + height, { maxWidth: slot.width })
      .setFontSize(fontSize)
      .setFont(font.fontName, font.fontStyle);

    // oxlint-disable-next-line id-length
    slot.y += 1.25 * height;
    slot.height -= 1.25 * height;
  }

  // Render empty figure if no data
  if (!params.data || params.data.length === 0) {
    return renderEmptyVegaChart(params);
  }

  const spec = createVegaLSpec(figure.type as Mark, data, {
    // oxlint-disable-next-line no-explicit-any
    ...(figParams as { label: any; value: any }),
    colorMap,
    recurrence,
    period: doc.period,
    width: slot.width,
    height: slot.height,
  });

  const view = await Promise.resolve(createVegaView(spec)).catch(
    (error) =>
      new RenderError(error.message, 'VegaError', {
        vegaSpec: { ...spec, datasets: undefined },
      })
  );

  if (view instanceof Error) {
    throw view;
  }

  doc.pdf.addImage({
    ...slot,
    // JsPDF only supports PNG, TIFF, JPG, WEBP & BMP meanwhile
    // Vega can only export to Canvas (with typings issues), SVG & PNG
    imageData: await view.toImageURL('png', 1.5),
  });
};

/**
 * Render a figure based on its type into the PDF report
 *
 * @param params
 *
 * @returns Promise until the figure is rendered
 */
const renderFigure: RenderFigureFnc = (params) => {
  let render = renderVegaChart;
  switch (params.figure.type) {
    case 'table':
      render = renderTable;
      break;

    case 'md':
      render = renderMarkdown;
      break;

    case 'metric':
      render = renderMetrics;
      break;

    default:
      break;
  }

  return render(params);
};

// oxlint-disable-next-line import/no-default-export
export default renderFigure;
