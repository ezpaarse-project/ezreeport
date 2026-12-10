import EventEmitter from 'node:events';
import { Readable } from 'node:stream';

import type { GenerationQueueDataType } from '@ezreeport/models/queues';
import type {
  ReportErrorMetaType,
  ReportErrorNamesType,
  ReportErrorType,
  ReportResultType,
} from '@ezreeport/models/reports';
import type { TemplateBodyType } from '@ezreeport/models/templates';
import { add, differenceInMilliseconds, format } from '@ezreeport/dates';

import config from '~/lib/config';
import { appLogger } from '~/lib/logger';

import type { RenderEventMap } from '~/models/render';
import TypedError from '~/models/errors';
import { fetchElastic } from '~/models/fetch';
import { renderPdfWithVega } from '~/models/render';

import { createReportWriteStream } from '../rpc/client/files';
import TemplateError from './errors';

const { ttl } = config.report;

/**
 * Prepare report by ensuring paths, namespace and prepare result
 *
 * @param data - The generation data
 * @param startTime - When the generation started
 *
 * @returns The paths and the initial result
 */
function prepareReport(
  data: GenerationQueueDataType,
  startTime = new Date()
): { result: ReportResultType; reportId: string } {
  // Prepare file paths
  const todayStr = format(startTime, 'yyyy-MM');

  let filename = data.id;
  if (process.env.NODE_ENV !== 'production' && !data.writeActivity) {
    filename = data.task.id;
  }
  const reportId = `${todayStr}/${filename}`;

  const periodDifference = differenceInMilliseconds(
    data.period.end,
    data.period.start
  );

  // Prepare result
  const result: ReportResultType = {
    detail: {
      createdAt: startTime,
      destroyAt: add(startTime, {
        days: ttl.days,
        seconds: ttl.iterations * (periodDifference / 1000),
      }),
      files: { detail: `${reportId}.det.json` },
      jobId: data.id,
      locale: data.template.locale,
      meta: typeof data.writeActivity === 'object' ? data.writeActivity : {},
      period: {
        end: data.period.end,
        start: data.period.start,
      },
      taskId: data.task.id,
      took: 0,
    },
    success: true,
  };

  return {
    reportId,
    result,
  };
}

/**
 * Resolve whole report template
 *
 * @param data - The generation data
 *
 * @returns Resolved template
 */
function resolveReportTemplate(
  data: GenerationQueueDataType
): TemplateBodyType {
  const { template, task } = data;
  // Check version
  if (
    template.body.version !== task.template.version ||
    template.body.version !== 2
  ) {
    throw new TemplateError(
      `Resolved template's (template.v${template.body.version}: ${task.extendedId}, task.v${task.template.version}: ${task.name}) is not compatible with task`,
      'VersionMismatchError'
    );
  }

  // Use task's index
  template.body.index = task.template.index || undefined;

  // Use task's date field if provided
  if (task.template.dateField) {
    template.body.dateField = task.template.dateField;
  }

  // Merge task's filters if provided
  if (task.template.filters) {
    template.body.filters ??= [];
    template.body.filters.push(...task.template.filters);
  }

  // Insert task's layouts if provided
  if (task.template.inserts) {
    for (const { at, ...layout } of task.template.inserts) {
      template.body.layouts.splice(at, 0, layout);
    }
  }

  return template.body;
}

/**
 * Handle errors that happen while generating, and put it in result
 *
 * @param err - The error
 * @param result - The result
 * @param logger - The current logger
 * @param startTime - When the generation started
 */
function handleReportError(
  err: unknown,
  result: ReportResultType,
  logger: typeof appLogger,
  startTime = new Date()
): void {
  const error: ReportErrorType = {
    message: `${err}`,
    name: 'UnknownError',
    type: 'UnknownError',
  };

  if (err instanceof Error) {
    error.message = err.message;
    error.stack = err.stack?.split('\n    ') ?? [];
    if (err instanceof TypedError) {
      error.type = err.type;
      error.name = err.name as ReportErrorNamesType;
      error.cause = err.cause as ReportErrorMetaType;
    }
  }

  // Update result
  const res = result;
  res.success = false;
  res.detail = {
    ...result.detail,
    error,
    took: differenceInMilliseconds(new Date(), startTime),
  };

  logger.error({
    duration: result.detail.took,
    durationUnit: 'ms',
    err: {
      ...error,
      cause: {
        ...error.cause,
        esQuery: undefined,
        vegaSpec: undefined,
      },
    },
    msg: 'Report failed to generate',
    reportPath: result.detail.files.report,
  });
}

/**
 * Shorthand to stringify an object
 *
 * @param obj - The object
 *
 * @returns Stringified object
 */
const stringify = (obj: unknown) =>
  JSON.stringify(
    obj,
    null,
    process.env.NODE_ENV === 'production' ? undefined : 2
  );

export type GenerationEventMap = RenderEventMap & {
  start: [{ reportId: string }];
  'resolve:template': [TemplateBodyType];
  'fetch:template': [TemplateBodyType];
  'render:template': [TemplateBodyType];
  end: [ReportResultType];
};

/**
 * Generate report
 *
 * @param data - The report data
 * @param events - Event handler
 *
 * @fires #start When generation starts
 * @fires #resolve:template When template is resolved
 * @fires #fetch:template When data is fetched
 * @fires #render:slots When base slots are generated.
 * @fires #render:figure When figure is added in a slot.
 * @fires #render:layout When a layout is rendered.
 * @fires #render:template When template is rendered
 * @fires #end When generation ends
 *
 * @returns The result
 */
export async function generateReport(
  data: GenerationQueueDataType,
  events = new EventEmitter<GenerationEventMap>()
): Promise<ReportResultType> {
  const logger = appLogger.child({
    jobId: data.id,
    scope: 'generateReport',
  });

  // Prepare report
  const startTime = new Date();
  const { result, reportId } = prepareReport(data);

  /**
   * Send file to remote storage
   *
   * @param data - The file content
   * @param filename - The file name
   * @param taskId - The id of the task
   * @param destroyAt - When the file should be deleted
   *
   * @returns Promise resolving when file is sent
   */
  const writeReportFile = async (
    content: Buffer,
    filename: string
  ): Promise<void> => {
    const remoteStream = await createReportWriteStream(
      filename,
      data.task.id,
      result.detail.destroyAt
    );

    // oxlint-disable-next-line promise/avoid-new
    return new Promise<void>((resolve, reject) => {
      remoteStream
        .on('finish', () => resolve())
        .on('error', (err) => reject(err));

      Readable.from(content).pipe(remoteStream);
    });
  };

  logger.info({
    msg: 'Generation of report started',
    namespace: data.namespace.name,
    reportId,
    task: data.task.name,
    taskId: data.task.id,
    template: data.template.name,
    templateId: data.task.extendedId,
  });
  events.emit('start', { reportId });

  let template: TemplateBodyType | undefined;
  try {
    // Resolve template
    template = resolveReportTemplate(data);
    logger.debug('Template resolved');
    events.emit('resolve:template', template);

    // Resolve auth
    result.detail.auth = data.namespace.fetchLogin;

    // Fetch data
    await Promise.all(
      template.layouts.map(async (layout, index) => {
        try {
          const res = await fetchElastic({
            auth: data.namespace.fetchLogin.elastic,
            dateField: template!.dateField,
            figures: layout.figures,
            filters: template!.filters,
            index: template!.index || '',
            period: data.period,
            recurrence: data.task.recurrence,
          });

          return res;
        } catch (error) {
          if (error instanceof Error) {
            const cause = error.cause ?? {};
            error.cause = { ...cause, layout: index };
          }
          throw error;
        }
      })
    );
    logger.debug('Data fetched');
    events.emit('fetch:template', template);

    // Render report
    const { data: pdfData, pageCount } = await renderPdfWithVega(
      {
        debug: data.printDebug ?? false,
        doc: {
          locale: data.template.locale,
          name: data.task.name,
          namespace: data.namespace,
          period: data.period,
        },
        grid: template.grid || { cols: 2, rows: 2 },
        layouts: template.layouts,
        recurrence: data.task.recurrence,
      },
      // @ts-expect-error - events mismatch
      events
    );
    logger.debug({
      msg: 'Report generated',
      pageCount,
      size: pdfData.byteLength,
      sizeUnit: 'B',
    });
    events.emit('render:template', template);

    // Update result
    result.detail = {
      ...result.detail,
      sendingTo: data.targets,
      stats: {
        pageCount,
        size: pdfData.byteLength,
      },
      took: differenceInMilliseconds(new Date(), startTime),
    };

    await writeReportFile(pdfData, `${reportId}.rep.pdf`);
    result.detail.files.report = `${reportId}.rep.pdf`;
    logger.debug({
      msg: 'Report wrote',
      reportPath: `${reportId}.rep.pdf`,
    });

    logger.info({
      genDuration: result.detail.took,
      genDurationUnit: 'ms',
      msg: 'Report successfully generated',
    });
  } catch (error) {
    handleReportError(error, result, logger, startTime);
  }

  // Write detail when process is ending
  try {
    await writeReportFile(
      Buffer.from(stringify(result), 'utf8'),
      `${reportId}.det.json`
    );
    result.detail.files.detail = `${reportId}.det.json`;
    logger.debug({
      detailPath: `${reportId}.det.json`,
      msg: 'Detail wrote',
    });
  } catch (error) {
    logger.error({
      err: error,
      msg: 'Unable to write detail',
    });
  }

  // Write debug when process is ending
  try {
    await writeReportFile(
      Buffer.from(stringify(template), 'utf8'),
      `${reportId}.deb.json`
    );
    result.detail.files.debug = `${reportId}.deb.json`;
    logger.debug({
      detailPath: result.detail.files.debug,
      msg: 'Debug wrote',
    });
  } catch (error) {
    logger.error({
      err: error,
      msg: 'Unable to write debug',
    });
  }

  events.emit('end', result);
  return result;
}
