import { randomBytes } from 'node:crypto';

import type { Prisma } from '@ezreeport/database/types';
import { Access } from '@ezreeport/database/types';
import { ensureSchema } from '@ezreeport/models/lib/zod';

import { appLogger } from '~/lib/logger';
import prisma from '~/lib/prisma';

import type { NamespaceType } from '../namespaces/types';
import type { UserType } from '../users/types';
import { Namespace } from '../namespaces/types';
import { User } from '../users/types';

const logger = appLogger.child({ scope: 'perms' });

const accessValues: Record<Access, number> = {
  [Access.READ]: 1,
  [Access.READ_WRITE]: 2,
  [Access.SUPER_USER]: 3,
};

/**
 * Compare two access levels
 *
 * @param accessA - First access level
 * @param accessB - Second access level
 *
 * @returns `-1` if a < b, `0` if a === b, `1` if a > b
 */
function compareAccess(accessA: Access, accessB: Access): -1 | 0 | 1 {
  if (accessValues[accessA] === accessValues[accessB]) {
    return 0;
  }
  return accessValues[accessA] < accessValues[accessB] ? -1 : 1;
}

/**
 * Registered routes with access
 */
const accessPerRoute = new Map<string, Access>();

/**
 * Registered routes with admin required or not
 */
const adminPerRoute = new Map<string, boolean>();

/**
 * Register route with given access level
 *
 * @param route - Route name
 * @param access - Access level
 */
export function registerRouteWithAccess(route: string, access: Access): void {
  logger.debug({
    access,
    msg: 'Registered route with minimum access',
    route,
  });
  accessPerRoute.set(route, access);
}

/**
 * Register route with given admin state
 *
 * @param route - Route name
 * @param isAdminRequired - Is admin required
 */
export function registerRoute(route: string, isAdminRequired: boolean): void {
  logger.debug({
    isAdminRequired,
    msg: 'Registered route with admin required',
    route,
  });
  adminPerRoute.set(route, isAdminRequired);
}

/**
 * Generate auth token for user
 *
 * @returns Auth token
 */
export function generateToken(): Promise<string> {
  // oxlint-disable-next-line promise/avoid-new
  return new Promise<string>((resolve, reject) => {
    // oxlint-disable-next-line promise/prefer-await-to-callbacks
    randomBytes(124, (err, buf) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(buf.toString('base64'));
    });
  });
}

/**
 * Get user by token
 *
 * @param token - The auth token
 *
 * @returns The user
 */
export async function getUserByToken(token: string): Promise<UserType | null> {
  const data = await prisma.user.findUnique({ where: { token } });
  return data && ensureSchema(User, data);
}

/**
 * Get namespaces of user
 *
 * @param username - The username
 * @param access - The minimum required access
 *
 * @returns The namespaces
 */
export async function getNamespacesOfUser(
  username: string,
  access?: Access
): Promise<NamespaceType[]> {
  const where: Prisma.MembershipWhereInput = {
    username,
  };

  switch (access) {
    case Access.READ_WRITE:
      where.access = { in: [Access.READ_WRITE, Access.READ] };
      break;
    case Access.READ:
      where.access = { in: [Access.READ] };
      break;

    default:
      break;
  }

  const memberships = await prisma.membership.findMany({
    select: {
      namespace: true,
    },
    where,
  });

  const namespacesMap = new Map(
    memberships.map(({ namespace }) => [namespace.id, namespace])
  );

  // oxlint-disable-next-line promise/prefer-await-to-then
  return Promise.all(
    [...namespacesMap.values()].map((namespace) =>
      ensureSchema(
        Namespace,
        namespace,
        () => `Failed to parse namespace ${namespace.id}`
      )
    )
  );
}

/**
 * Get namespaces of admin
 *
 * @returns The namespaces
 */
export async function getNamespacesOfAdmin(): Promise<NamespaceType[]> {
  const namespaces = await prisma.namespace.findMany();

  // oxlint-disable-next-line promise/prefer-await-to-then
  return Promise.all(
    namespaces.map((namespace) =>
      ensureSchema(
        Namespace,
        namespace,
        () => `Failed to parse namespace ${namespace.id}`
      )
    )
  );
}

/**
 * Get allowed routes of a user using registered routes
 *
 * @param username - The username
 *
 * @returns Routes & if user is allowed
 */
export async function getRoutesOfUser(
  username: string
): Promise<Map<string, boolean>> {
  const user = await prisma.user.findUniqueOrThrow({ where: { username } });

  const routes = new Map<string, boolean>(
    [...adminPerRoute].map(([route, adminRequired]) => [
      route,
      user.isAdmin >= adminRequired,
    ])
  );

  return routes;
}

/**
 * Get allowed routes of a user using registered routes, grouped by namespace
 *
 * @param username - The username
 *
 * @returns Routes & if user is allowed
 */
export async function getRoutesPerNamespaceOfUser(
  username: string
): Promise<Map<string, Map<string, boolean>>> {
  const memberships = await prisma.membership.findMany({
    where: {
      username,
    },
  });

  const routesPerNamespace = new Map<string, Map<string, boolean>>(
    memberships.map(({ namespaceId, access }) => [
      namespaceId,
      new Map(
        [...accessPerRoute].map(([route, minAccess]) => [
          route,
          compareAccess(access, minAccess) >= 0,
        ])
      ),
    ])
  );

  return routesPerNamespace;
}

export async function getRoutesPerNamespaceOfAdmin(): Promise<
  Map<string, Map<string, boolean>>
> {
  const namespaces = await prisma.namespace.findMany();

  const routesPerNamespace = new Map<string, Map<string, boolean>>(
    namespaces.map(({ id }) => [
      id,
      new Map([...accessPerRoute].map(([route]) => [route, true])),
    ])
  );

  return routesPerNamespace;
}

export { Access } from '@ezreeport/database/types';
