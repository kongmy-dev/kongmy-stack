/**
 * @kongmy-stack/db — database layer with multi-adapter support.
 *
 * Exports:
 * - Adapters: createInMemoryAdapter, createPGliteAdapter, createPostgresAdapter
 * - Schema: organizations, branches, users, roles, memberships, audit_log, document_sequences, invoices
 * - Helpers: generateId, allocateSequenceNumber, getCurrentSequenceValue, formatDocumentNumber, getCurrentTimestamp
 * - Repos: invoiceRepo (example)
 * - Scope: withScope, assertEntityInScope, TenantScope
 * - Types: Invoice, InvoiceInput, DbInstance, RawExecutor
 */

// Adapters
export { createInMemoryAdapter } from './adapters/in-memory.ts';
export { createPGliteAdapter, createPGliteAdapterWithFile } from './adapters/pglite.ts';
export {
  closePostgresAdapter,
  createPostgresAdapter,
  type DbInstance
} from './adapters/postgres.ts';
// Helpers
export {
  allocateSequenceNumber,
  formatDocumentNumber,
  generateId,
  getCurrentSequenceValue,
  getCurrentTimestamp,
  getRawExecutor,
  type RawExecutor
} from './helpers.ts';
// Repos
export { type Invoice, type InvoiceInput, invoiceRepo } from './repos.ts';
// Schema
export {
  auditLog,
  branches,
  documentSequences,
  invoices,
  memberships,
  organizations,
  roles,
  users
} from './schema.ts';

// Scope
export {
  assertEntityInScope,
  type ScopedRepo,
  ScopeViolationError,
  type TenantScope,
  withScope
} from './with-scope.ts';
