import type { IncomingHttpHeaders } from 'node:http';

import {
  Client,
  type ClientOptions,
  type estypes as ElasticTypes,
} from '@elastic/elasticsearch';
import { merge } from 'lodash';

import type { HeartbeatType } from '@ezreeport/heartbeats/types';

import config from '~/lib/config';
import { appLogger } from '~/lib/logger';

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

// Parse some env var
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
 * Get elastic client once it's ready
 *
 * @returns Elastic client
 */
function getElasticClient(): Client {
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
 * Simplify mapping by flattening object using dot notation
 *
 * @param properties - Elastic raw mapping
 *
 * @returns Map of dot notation keys and type as value
 */
function simplifyMapping(
  properties: Record<string, ElasticTypes.MappingProperty>
): Record<string, string> {
  const res: Record<string, string> = {};
  for (const [field, mapping] of Object.entries(properties)) {
    if (mapping.type) {
      res[field] = mapping.type;
    }

    if ('properties' in mapping && mapping.properties) {
      const sub = simplifyMapping(mapping.properties);
      for (const [subField, type] of Object.entries(sub)) {
        res[`${field}.${subField}`] = type;
      }
    }
  }

  return res;
}

/**
 * Ping elastic to check connection
 *
 * @returns If elastic is up
 */
export async function elasticPing(): Promise<
  Omit<HeartbeatType, 'nextAt' | 'updatedAt'>
> {
  const elastic = getElasticClient();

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
 * Shorthand to list indices with elastic
 *
 * @param runAs - The user to impersonate (see https://www.elastic.co/guide/en/elasticsearch/reference/7.17/run-as-privilege.html)
 *
 * @returns The indices names
 */
export async function elasticListIndices(runAs?: string): Promise<string[]> {
  const elastic = getElasticClient();

  const { indices, aliases } = await elastic.indices.resolveIndex(
    { name: '*' },
    { headers: resolveESHeaders({ runAs }) }
  );

  const hiddenRegex = /^\./v;
  return [
    ...indices.map((index) => index.name),
    ...aliases.map((alias) => alias.name),
  ].filter((name) => !hiddenRegex.test(name));
}

/**
 * Shorthand to get index mapping with elastic
 *
 * @param indexName - name of the index
 * @param runAs - The user to impersonate (see https://www.elastic.co/guide/en/elasticsearch/reference/7.17/run-as-privilege.html)
 *
 * @returns The js-like index mapping
 */
export async function elasticIndexMapping(
  indexName: string,
  runAs?: string
): Promise<Record<string, string>> {
  const elastic = getElasticClient();

  const { body } = await elastic.indices.getMapping(
    { index: indexName },
    { headers: resolveESHeaders({ runAs }) }
  );

  // Keep all the keys of all the indices
  const mappings = Object.values(body).map(
    (index) => index.mappings.properties ?? {}
  );
  const globalMapping = merge({}, ...mappings);
  return simplifyMapping(globalMapping);
}

export async function elasticResolveIndex(
  index: string,
  runAs?: string
): Promise<string[]> {
  const elastic = getElasticClient();

  try {
    const { indices, aliases } = await elastic.indices.resolveIndex(
      { name: index },
      { headers: resolveESHeaders({ runAs }) }
    );

    return [
      ...indices.map((indx) => indx.name),
      ...aliases.map((alias) => alias.name),
    ].toSorted((nameA, nameB) => nameA.localeCompare(nameB));
  } catch (error) {
    const elasticError = error as {
      meta?: { body?: { error?: { type?: string } } };
    } & Error;
    if (elasticError.meta?.body?.error?.type === 'security_exception') {
      return [];
    }
    throw error;
  }
}
