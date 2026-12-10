import type { MdImgRemoteRequestor } from '@ezpaarse-project/jspdf-md';
import { MdParser } from '@ezpaarse-project/jspdf-md';

import { http } from '~/lib/http-requests';
import { appLogger } from '~/lib/logger';

import type { PDFReport } from '~/models/render/pdf/types';
import type { Position } from '~/models/render/types';

interface MdParams {
  start: Position;
  width: number;
  height: number;
}

export type InputMdParams = Omit<MdParams, 'width' | 'height' | 'start'>;

const logger = appLogger.child({ scope: 'md-to-pdf' });

const mdLogger: Console = {
  ...console,
  debug: (msg, ...args) => logger.trace({ args, msg }),
  error: (msg, ...args) => logger.error({ args, msg }),
  info: (msg, ...args) => logger.info({ args, msg }),
  log: (msg, ...args) => logger.debug({ args, msg }),
  warn: (msg, ...args) => logger.warn({ args, msg }),
};

/**
 * The method used to fetch images
 *
 * @param url - The url of the ressource
 * @param method - The method used to get the ressource
 *
 * @returns The data fetched
 */
const fetcher: MdImgRemoteRequestor = async (url, method) => {
  const { _data, headers } = await http.raw(url, {
    method,
    responseType: 'arrayBuffer',
  });

  if (_data) {
    return {
      data: _data,
      headers: Object.fromEntries(headers.entries()),
    };
  }

  throw new Error(`${url} didn't send any data`);
};

/**
 * Add text (as Markdown) to PDF
 *
 * @param doc - The PDF report
 * @param data - The data (the text to show)
 * @param params - Other params
 */
export const addMdToPDF = async (
  doc: PDFReport,
  data: string,
  params: MdParams
): Promise<void> => {
  const mdDoc = await new MdParser(data, mdLogger).parse();

  await mdDoc.loadImages(fetcher, 'assets');

  mdDoc.render(
    doc.pdf,
    { pageBreak: false },
    {
      // oxlint-disable-next-line id-length
      x: params.start.x,
      // oxlint-disable-next-line id-length
      y: params.start.y,
      width: params.width,
      height: params.height,
    }
  );
};
