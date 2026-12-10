import type {
  ApiDeletedResponse,
  ApiRequestOptions,
  ApiResponse,
  ApiResponsePaginated,
  SdkPaginated,
} from '~/lib/api';
import { apiRequestOptionsToQuery } from '~/lib/api';
import { client } from '~/lib/fetch';
import { transformCreatedUpdated } from '~/lib/transform';

import { assignPermission } from '~/helpers/permissions/decorator';

import type { InputTemplate, RawTemplate, Template } from './types';

type PaginatedTemplates = SdkPaginated<Omit<Template, 'body'>> & {
  meta: { default: string };
};

/**
 * Get all available templates
 *
 * @returns All templates' info
 */
export async function getAllTemplates(
  opts?: ApiRequestOptions & { include?: string[] }
): Promise<PaginatedTemplates> {
  const {
    content,
    meta: { total, count, page, ...meta },
  } = await client.fetch<
    ApiResponsePaginated<Omit<RawTemplate, 'body'>, { default: string }>
  >('/templates', {
    query: { ...apiRequestOptionsToQuery(opts), include: opts?.include },
  });

  return {
    count,
    items: content.map(transformCreatedUpdated),
    meta,
    page,
    total,
  };
}
assignPermission(getAllTemplates, 'GET /templates', true);

/**
 * Get template info
 *
 * @param templateOrId - Template or Template's id
 *
 * @returns Template info
 */
export async function getTemplate(
  templateOrId: Omit<Template, 'body'> | string,
  include?: string[]
): Promise<Template> {
  const id = typeof templateOrId === 'string' ? templateOrId : templateOrId.id;
  if (!id) {
    throw new Error('Template id is required');
  }

  const { content } = await client.fetch<ApiResponse<RawTemplate>>(
    `/templates/${id}`,
    {
      query: { include },
    }
  );

  return transformCreatedUpdated(content);
}
assignPermission(getTemplate, 'GET /templates/:id', true);

/**
 * Create a new template
 *
 * @param template - Template's data
 *
 * @returns Created template's info
 */
export async function createTemplate(
  template: InputTemplate
): Promise<Template> {
  const { content } = await client.fetch<ApiResponse<RawTemplate>>(
    '/templates',
    {
      body: template,
      method: 'POST',
    }
  );

  return transformCreatedUpdated(content);
}
assignPermission(createTemplate, 'POST /templates');

/**
 * Update or create a template
 *
 * @param template - Template's data **with id**
 *
 * @returns Updated/Created Template's info
 */
export async function upsertTemplate({
  id,
  ...template
}: InputTemplate & { id: string }): Promise<Template> {
  const { content } = await client.fetch<ApiResponse<RawTemplate>>(
    `/templates/${id}`,
    {
      body: template,
      method: 'PUT',
    }
  );

  return transformCreatedUpdated(content);
}
assignPermission(upsertTemplate, 'PUT /templates/:id');

/**
 * Delete a template
 *
 * @param templateOrId - Template or Template's id
 *
 * @returns Whether the template was deleted
 */
export async function deleteTemplate(
  templateOrId: Omit<Template, 'body'> | string
): Promise<boolean> {
  const id = typeof templateOrId === 'string' ? templateOrId : templateOrId.id;
  if (!id) {
    return false;
  }

  const { content } = await client.fetch<ApiDeletedResponse>(
    `/templates/${id}`,
    { method: 'DELETE' }
  );

  return content.deleted;
}
assignPermission(deleteTemplate, 'DELETE /templates/:id');
