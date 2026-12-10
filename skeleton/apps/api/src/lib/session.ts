/**
 * Session Provider Seam (ADR-0002, ADR-0008)
 *
 * Two adapters:
 * 1. betterAuthProvider: Real BetterAuth with drizzle DB backing
 * 2. headerMockProvider: Header-based mock (x-user-id, x-org-id, x-roles) for tests
 *
 * This seam enables dogfooding real auth during development while keeping
 * existing contract tests green without changes.
 */

import { type DbInstance, getRawExecutor } from '@kongmy-stack/db';
import type { Context } from 'hono';
import { logError } from './log.ts';

/**
 * Row shapes for the raw auth lookups below. RawExecutor hands back
 * Record<string, unknown>, so the columns each query selects are named once here
 * rather than re-asserted as `any` at every access.
 */
interface SessionRow {
  user_id: string;
}
interface BetterAuthUserRow {
  email: string;
}
interface AuthUserRow {
  user_id: string;
  organization_id: string;
}
interface MembershipRow {
  membership_id: string;
  role_id: string;
}
interface RolePermissionsRow {
  permission_ids?: string[] | null;
}
interface RoleNameRow {
  name: string;
}

export interface Session {
  userId: string;
  organizationId: string;
  email: string;
  roles: string[];
  permissions: Set<string>;
}

export interface SessionProvider {
  /**
   * Extract session from the request. Returns null if no active session.
   */
  getSession(ctx: Context): Promise<Session | null>;
}

/**
 * Header-based mock provider for existing tests.
 * Keeps all 13 contract tests green unchanged.
 *
 * Headers:
 * - x-user-id: user ID (defaults to 'user_test')
 * - x-org-id: organization ID (defaults to 'org_test')
 * - x-roles: comma-separated role names (defaults to 'user')
 * - x-anonymous: 'true' signals no session (401)
 *
 * Permission logic: only admin role can do things (mock behavior).
 * In real app, permissions are loaded from db roles/memberships.
 */
export function headerMockProvider(): SessionProvider {
  return {
    async getSession(ctx: Context): Promise<Session | null> {
      // x-anonymous: true signals 401 (no session)
      const hasAnonymousHeader = ctx.req.header('x-anonymous') === 'true';

      if (hasAnonymousHeader) {
        return null;
      }

      const userId = ctx.req.header('x-user-id') || 'user_test';
      const organizationId = ctx.req.header('x-org-id') || 'org_test';
      const rolesHeader = ctx.req.header('x-roles') || 'user';
      const roles = rolesHeader
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);

      // Mock: admin role gets all permissions, others get none
      const permissions = new Set<string>();
      if (roles.includes('admin')) {
        // Invoice permissions
        permissions.add('invoice:read');
        permissions.add('invoice:create');
        permissions.add('invoice:update');
        permissions.add('invoice:delete');
        permissions.add('invoice:post');
        permissions.add('invoice:cancel');
        permissions.add('invoice:send');
        // Product permissions (for registerResource test)
        permissions.add('product:read');
        permissions.add('product:create');
        permissions.add('product:update');
        permissions.add('product:delete');
      }

      return {
        userId,
        organizationId,
        email: `${userId}@test.example`,
        roles,
        permissions
      };
    }
  };
}

/**
 * Real BetterAuth provider.
 * Reads session from auth_session cookie + loads permissions from db roles/memberships.
 *
 * Flow:
 * 1. Extract auth_session cookie from request
 * 2. Look up the session in better_auth_session table
 * 3. Get the better-auth user
 * 4. Find our authorization user record (to get organizationId)
 * 5. Load memberships for this user (in the org/branch)
 * 6. Load roles and their permission_ids
 * 7. Return Session with full permission set
 */
export function betterAuthProvider(db: DbInstance): SessionProvider {
  return {
    async getSession(ctx: Context): Promise<Session | null> {
      try {
        // Extract session token from cookie
        const cookieHeader = ctx.req.header('cookie') || '';
        const sessionMatch = cookieHeader.match(/auth_session=([^;]+)/);
        if (!sessionMatch?.[1]) {
          return null;
        }

        const sessionToken = sessionMatch[1];

        // Look up session in database. rawDb is optional on DbInstance; both drizzle
        // and the raw executor expose query().
        const executor = getRawExecutor(db);
        const sessionResult = await executor.query<SessionRow>(
          'SELECT * FROM better_auth_session WHERE token = $1 AND expires_at > NOW() LIMIT 1',
          [sessionToken]
        );

        const sessionRow = sessionResult.rows[0];
        if (!sessionRow) {
          return null;
        }

        // Get the better-auth user
        const userResult = await executor.query<BetterAuthUserRow>(
          'SELECT * FROM better_auth_user WHERE id = $1 LIMIT 1',
          [sessionRow.user_id]
        );

        const betterAuthUser = userResult.rows[0];
        if (!betterAuthUser) {
          return null;
        }

        // Find our authorization user record by email.
        // This links the better-auth user to our org/roles.
        const authUserResult = await executor.query<AuthUserRow>(
          'SELECT * FROM users WHERE email = $1 LIMIT 1',
          [betterAuthUser.email]
        );

        const authUser = authUserResult.rows[0];
        if (!authUser) {
          // Authenticated but not provisioned in our authorization tables.
          return null;
        }

        // Load memberships for this user in their org
        const membershipResult = await executor.query<MembershipRow>(
          `SELECT membership_id, role_id FROM memberships
           WHERE user_id = $1 AND organization_id = $2`,
          [authUser.user_id, authUser.organization_id]
        );

        const memberships = membershipResult.rows;

        // Load all roles and collect permissions
        const permissions = new Set<string>();
        for (const membership of memberships) {
          const roleResult = await executor.query<RolePermissionsRow>(
            'SELECT permission_ids FROM roles WHERE role_id = $1',
            [membership.role_id]
          );

          // permission_ids is JSONB
          const role = roleResult.rows[0];
          for (const perm of role?.permission_ids ?? []) {
            permissions.add(perm);
          }
        }

        // Extract role names from memberships
        const roleResult = await executor.query<RoleNameRow>(
          `SELECT DISTINCT r.name FROM roles r
           JOIN memberships m ON r.role_id = m.role_id
           WHERE m.user_id = $1 AND m.organization_id = $2`,
          [authUser.user_id, authUser.organization_id]
        );

        const roles = roleResult.rows.map((r) => r.name);

        return {
          userId: authUser.user_id,
          organizationId: authUser.organization_id,
          email: betterAuthUser.email,
          roles,
          permissions
        };
      } catch (err) {
        logError('betterauth_provider_error', err);
        return null;
      }
    }
  };
}
