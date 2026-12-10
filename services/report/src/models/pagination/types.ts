import { z } from '@ezreeport/models/lib/zod';

import { zSuccessResponseWithMeta } from '~/routes/v2/responses';

/**
 * Validation for pagination
 */
export const PaginationQuery = z.object({
  count: z.coerce
    .number()
    .int()
    .min(0)
    .default(15)
    .describe('Count of items wanted'),

  order: z.enum(['asc', 'desc']).default('asc').describe('Sort order'),

  page: z.coerce.number().int().min(1).default(1).describe('Page number'),

  sort: z.string().optional().describe('Sort field'),
});

/**
 * Type for pagination
 */
export type PaginationType = z.infer<typeof PaginationQuery>;

export interface PaginationMeta {
  page: number;
  total: number;
  count: number;
}

export const zPaginationResponse = <
  Content extends z.ZodSchema,
  Meta extends z.ZodObject,
>(
  content: Content,
  customMeta?: Meta
) =>
  zSuccessResponseWithMeta(
    z.array(content).min(0),

    z.object({
      ...customMeta?.shape,

      count: z.int().min(0).describe('Count of items returned'),

      page: z.int().min(1).describe('Page number'),

      total: z.int().min(0).describe('Total number of items'),
    })
  );
