import type { Prisma } from '@ezreeport/database/types';
import { ensureSchema } from '@ezreeport/models/lib/zod';

import prisma from '~/lib/prisma';

import type { PaginationType } from '~/models/pagination/types';
import { buildPaginatedRequest } from '~/models/pagination';

import type { GenerationIncludeFieldsType, GenerationType } from './types';
import { Generation } from './types';

function applyIncludes(
  fields: GenerationIncludeFieldsType[]
): Prisma.GenerationInclude {
  let onlyTask = false;
  let task: Prisma.TaskInclude | undefined;

  if (fields.includes('task.namespace')) {
    task = task || {};
    task.namespace = true;
  }

  if (fields.includes('task.extends.tags')) {
    task = task || {};
    task.extends = { select: { tags: true } };
  }

  if (fields.includes('task')) {
    onlyTask = true;
  }

  return {
    task: task ? { include: task } : onlyTask,
  };
}

/**
 * Get all generations
 *
 * @param include - Fields to include
 * @param pagination - Pagination options
 *
 * @returns All generations following pagination
 */
export async function getAllGenerations(
  include?: GenerationIncludeFieldsType[],
  pagination?: PaginationType
): Promise<GenerationType[]> {
  // Prepare Prisma query
  const prismaQuery: Prisma.GenerationFindManyArgs =
    buildPaginatedRequest(pagination);

  // Apply includes
  if (include) {
    prismaQuery.include = applyIncludes(include);
  }

  // Fetch data
  const data = await prisma.generation.findMany(prismaQuery);

  // Ensure data
  const generations = await Promise.all(
    data.map((generation) =>
      ensureSchema(
        Generation,
        generation,
        (gen) => `Failed to parse generation ${gen.id}`
      )
    )
  );
  return generations;
}

/**
 * Get one generation
 *
 * @param id - The generation's id
 * @param include - Fields to include
 *
 * @returns The found generation, or `null` if not found
 */
export async function getGeneration(
  id: string,
  include?: GenerationIncludeFieldsType[]
): Promise<GenerationType | null> {
  const prismaQuery: Prisma.GenerationFindUniqueArgs = { where: { id } };

  // Apply includes
  if (include) {
    prismaQuery.include = applyIncludes(include);
  }

  const generation = await prisma.generation.findUnique(prismaQuery);

  return generation && ensureSchema(Generation, generation);
}

/**
 * Get count of generation
 *
 * @param filters - Filters options
 *
 * @returns Count of generation
 */
export async function countGenerations(): Promise<number> {
  const prismaQuery: Prisma.GenerationCountArgs = {};

  const result = await prisma.generation.count({
    ...prismaQuery,
    select: { id: true },
  });

  return result.id;
}

/**
 * Get if generation exists
 *
 * @param id - The generation's id
 *
 * @returns True if generation exists
 */
export async function doesGenerationExist(id: string): Promise<boolean> {
  const count = await prisma.generation.count({
    select: { id: true },
    where: { id },
  });

  return count.id > 0;
}
