import type { Template } from '~/modules/templates';
import { assignDependencies } from '~/helpers/permissions/decorator';
import { getTemplate, upsertTemplate } from '~/modules/templates';

export * from './editor';

/**
 * Change visibility of a template
 *
 * @param templateOrId - Template or Template's id
 * @param hidden - New state
 *
 * @returns Updated template
 */
export async function changeTemplateVisibility(
  templateOrId: Omit<Template, 'body'> | string,
  hidden: boolean
): Promise<Template> {
  const base = await getTemplate(templateOrId, ['tags']);

  const template = await upsertTemplate({
    body: base.body,
    hidden,
    id: base.id,
    locale: base.locale,
    name: base.name,
    tags: base.tags,
  });

  return template;
}
assignDependencies(changeTemplateVisibility, [getTemplate, upsertTemplate]);
