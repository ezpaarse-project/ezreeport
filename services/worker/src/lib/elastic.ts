import type { IncomingHttpHeaders } from 'node:http';

import {
  Client,
  type ClientOptions,
  type estypes as ElasticTypes,
} from '@elastic/elasticsearch';

import type { HeartbeatType } from '@ezreeport/heartbeats/types';

import config from './config';
import { appLogger } from './logger';

const logger = appLogger.child(
  { scope: 'elastic' },
  {
    redact: {
      censor: (value) => value && ''.padStart(`${value}`.length, '*'),
      paths: ['config.auth.password'],
    },
  }
);

const { url, username, password, apiKey } = config.elasticsearch;

const ES_AUTH = apiKey ? { apiKey } : { password, username };

const clientConfig: ClientOptions = {
  auth: ES_AUTH,
  node: {
    url: new URL(url),
  },
  tls: {
    rejectUnauthorized: false,
  },
};

let client: Client | null = null;

/**
 * Shorthand to resolve needed headers
 *
 * @param opts - Options to resolve headers
 *
 * @returns Headers to pass to ES
 */
const resolveESHeaders = (opts: { runAs?: string }): IncomingHttpHeaders => ({
  'es-security-runas-user': opts.runAs,
});

/**
 * Get elastic client
 *
 * @returns Elastic client
 */
export function initElasticClient(): Client {
  if (!client) {
    client = new Client(clientConfig);

    logger.info({
      config: clientConfig.node,
      msg: 'Elastic client ready',
    });
  }

  return client;
}

/**
 * Ping elastic to check connection
 *
 * @returns If elastic is up
 */
export async function elasticPing(): Promise<
  Omit<HeartbeatType, 'nextAt' | 'updatedAt'>
> {
  const elastic = initElasticClient();

  const {
    nodes: { versions, fs },
    cluster_name,
  } = await elastic.cluster.stats();

  return {
    filesystems: [
      {
        available: fs.available_in_bytes ?? 0,
        name: 'elastic',
        total: fs.total_in_bytes ?? 0,
        used: (fs.total_in_bytes ?? 0) - (fs.available_in_bytes ?? 0),
      },
    ],
    hostname: cluster_name,
    service: 'elastic',
    version: versions.at(0),
  };
}

/**
 * Shorthand to search multiple queries with elastic
 *
 * @param params - The search params
 * @param runAs - The user to impersonate (see https://www.elastic.co/guide/en/elasticsearch/reference/7.17/run-as-privilege.html)
 *
 * @returns The results of the search
 */
export const elasticMSearch = <ResponseType extends Record<string, unknown>>(
  params: ElasticTypes.MsearchRequest,
  runAs?: string
): Promise<ElasticTypes.MsearchResponse<ResponseType>> => {
  const elastic = initElasticClient();

  const headers: Record<string, unknown> = {};
  if (runAs) {
    headers['es-security-runas-user'] = runAs;
  }

  return elastic.msearch(params, { headers: resolveESHeaders({ runAs }) });
};
