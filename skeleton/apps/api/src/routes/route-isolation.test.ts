import { beforeAll, describe, expect, it } from 'bun:test'
import { createTestApp, createTestInvoice } from '../test-utils.js'

const ANON_HEADERS = {
  'x-anonymous': 'true',
}

const ALPHA_HEADERS = {
  'content-type': 'application/json',
  'x-org-id': 'org_alpha',
  'x-branch-id': 'branch_alpha',
  'x-user-id': 'user_alpha',
  'x-roles': 'admin',
}

const BETA_HEADERS = {
  'content-type': 'application/json',
  'x-org-id': 'org_beta',
  'x-branch-id': 'branch_beta',
  'x-user-id': 'user_beta',
  'x-roles': 'admin',
}

type RouteSpec =
  | { readonly scope: 'public' }
  | {
      readonly scope: 'tenant'
      readonly check: (
        app: Awaited<ReturnType<typeof createTestApp>>['app'],
        alphaInvoiceId: string
      ) => Promise<void>
    }

const ROUTE_SPECS: Record<string, RouteSpec> = {
  'GET /health': { scope: 'public' },
  'GET /metrics': { scope: 'public' },
  'GET /openapi.json': { scope: 'public' },
  'POST /auth/sign-in': { scope: 'public' },
  'POST /auth/sign-out': { scope: 'public' },
  'GET /auth/me': {
    scope: 'tenant',
    check: async app => {
      const unauth = await app.request('/auth/me', { headers: ANON_HEADERS })
      expect(unauth.status).toBe(401)
      const beta = await app.request('/auth/me', { headers: BETA_HEADERS })
      expect(beta.status).toBe(200)
      const body = (await beta.json()) as { orgId?: string; userId?: string }
      expect(body.orgId).not.toBe('org_alpha')
    },
  },
  'GET /realtime': {
    scope: 'tenant',
    check: async app => {
      const unauth = await app.request('/realtime', { headers: ANON_HEADERS })
      expect(unauth.status).toBe(401)
    },
  },
  'GET /invoices': {
    scope: 'tenant',
    check: async (app, alphaInvoiceId) => {
      const unauth = await app.request('/invoices', { headers: ANON_HEADERS })
      expect(unauth.status).toBe(401)
      const beta = await app.request('/invoices', { headers: BETA_HEADERS })
      expect(beta.status).toBe(200)
      const body = (await beta.json()) as { data: Array<{ id: string }> }
      expect(body.data.some(inv => inv.id === alphaInvoiceId)).toBe(false)
    },
  },
  'GET /invoices/:id': {
    scope: 'tenant',
    check: async (app, alphaInvoiceId) => {
      const unauth = await app.request(`/invoices/${alphaInvoiceId}`, { headers: ANON_HEADERS })
      expect(unauth.status).toBe(401)
      const beta = await app.request(`/invoices/${alphaInvoiceId}`, { headers: BETA_HEADERS })
      expect(beta.status).toBe(403)
    },
  },
  'POST /invoices': {
    scope: 'tenant',
    check: async app => {
      const unauth = await app.request('/invoices', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...ANON_HEADERS },
        body: JSON.stringify(createTestInvoice()),
      })
      expect(unauth.status).toBe(401)
    },
  },
  'PUT /invoices/:id': {
    scope: 'tenant',
    check: async (app, alphaInvoiceId) => {
      const unauth = await app.request(`/invoices/${alphaInvoiceId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...ANON_HEADERS },
        body: JSON.stringify({ customerName: 'Hijacked' }),
      })
      expect(unauth.status).toBe(401)
      const beta = await app.request(`/invoices/${alphaInvoiceId}`, {
        method: 'PUT',
        headers: BETA_HEADERS,
        body: JSON.stringify({ customerName: 'Hijacked' }),
      })
      expect(beta.status).toBe(403)
    },
  },
  'DELETE /invoices/:id': {
    scope: 'tenant',
    check: async (app, alphaInvoiceId) => {
      const unauth = await app.request(`/invoices/${alphaInvoiceId}`, {
        method: 'DELETE',
        headers: ANON_HEADERS,
      })
      expect(unauth.status).toBe(401)
      const beta = await app.request(`/invoices/${alphaInvoiceId}`, {
        method: 'DELETE',
        headers: BETA_HEADERS,
      })
      expect(beta.status).toBe(403)
    },
  },
  'POST /invoices/:id/send': {
    scope: 'tenant',
    check: async (app, alphaInvoiceId) => {
      const unauth = await app.request(`/invoices/${alphaInvoiceId}/send`, {
        method: 'POST',
        headers: ANON_HEADERS,
      })
      expect(unauth.status).toBe(401)
      const beta = await app.request(`/invoices/${alphaInvoiceId}/send`, {
        method: 'POST',
        headers: BETA_HEADERS,
      })
      expect(beta.status).toBe(403)
    },
  },
}

describe('Exhaustive route tenant-isolation gate', () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>
  let alphaInvoiceId: string

  beforeAll(async () => {
    testApp = await createTestApp()
    const res = await testApp.app.request('/invoices', {
      method: 'POST',
      headers: ALPHA_HEADERS,
      body: JSON.stringify(createTestInvoice()),
    })
    expect(res.status).toBe(201)
    const created = (await res.json()) as { id: string }
    alphaInvoiceId = created.id
  })

  it('every registered API route is explicitly classified in ROUTE_SPECS', () => {
    const registered = [
      ...new Set(
        testApp.app.routes
          .filter(route => route.method !== 'ALL')
          .map(route => `${route.method} ${route.path}`)
      ),
    ].sort()
    const classified = Object.keys(ROUTE_SPECS).sort()
    expect(registered).toEqual(classified)
  })

  for (const [routeKey, spec] of Object.entries(ROUTE_SPECS)) {
    if (spec.scope !== 'tenant') continue
    it(`${routeKey} enforces unauthenticated rejection and cross-tenant isolation`, async () => {
      await spec.check(testApp.app, alphaInvoiceId)
    })
  }
})
