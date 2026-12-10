/**
 * @kongmy-stack/contract
 *
 * Zod SSOT: the single source of truth for all operations.
 * Everything derives from here: API routes, OpenAPI docs, MCP tools, generated clients, forms, URL state.
 *
 * ADR-0004: API design
 * ADR-0008: AuthZ (permission derivation)
 * ADR-0009: Scalar vocabulary
 * ADR-0010: Audit, OTel, metrics
 * ADR-0011: OpenAPI adapter (contracts import only zod)
 */

// ============================================================================
// Scalars (ADR-0009)
// ============================================================================

export type {
  Address,
  AuditStamp,
  BasisPoints,
  CurrencyCode,
  DateOnly,
  DateTime,
  DocumentNumber,
  DocumentStatus,
  Email,
  ExchangeRate,
  FileRef,
  Money,
  Phone,
  Quantity,
  TaxCode,
  Timezone,
  UnitOfMeasure,
  Version
} from './scalars.ts';
export {
  address,
  // Audit & Versioning
  auditStamp,
  // Tax & Rates
  basisPoints,
  // Money & Currency
  currencyCode,
  // Dates & Time
  dateOnly,
  dateTime,
  // Document Numbering
  documentNumber,
  // Domain Enums
  documentStatus,
  email,
  exchangeRate,
  // Files
  fileRef,
  // Identifiers
  id,
  money,
  // Contact Information
  phone,
  quantity,
  taxCode,
  timezone,
  // Quantities & Units
  unitOfMeasure,
  version
} from './scalars.ts';

// ============================================================================
// Errors (ADR-0004, ADR-0009)
// ============================================================================

export type {
  ErrorCode,
  ErrorEnvelope,
  HttpErrorResponse,
  ValidationErrorDetail
} from './errors.ts';
export {
  errorCode,
  errorEnvelope,
  httpErrorResponse,
  validationErrorDetail
} from './errors.ts';

// ============================================================================
// Helpers (ADR-0004, ADR-0008, ADR-0010)
// ============================================================================

export type {
  ActionContract,
  ActionOptions,
  PaginationMeta,
  PaginationQuery,
  PermissionId,
  ResourceContract,
  ResourceOptions,
  RouteMetadata,
  ToolDescriptor,
  ToolResult
} from './helpers.ts';
export {
  action,
  listResponse,
  paginationMeta,
  paginationQuery,
  resource
} from './helpers.ts';

// ============================================================================
// Document Lifecycle (ADR-0009)
// ============================================================================

export type {
  DocumentLifecycleActions,
  DocumentLifecycleOptions,
  DocumentLifecycleState
} from './document-lifecycle.ts';
export { documentLifecycle } from './document-lifecycle.ts';

// ============================================================================
// Realtime (ADR-0006)
// ============================================================================

export type { RealtimeEvent } from './realtime.ts';
export { realtimeEventSchema } from './realtime.ts';

// ============================================================================
// Example Contract (Reference)
// ============================================================================

export type {
  InvoiceCreateInput,
  InvoiceDraft,
  InvoiceListItem,
  InvoicePosted,
  InvoiceUpdateInput,
  SendInvoiceInput,
  SendInvoiceOutput
} from './example.ts';
export {
  invoiceCreateInput,
  invoiceDraft,
  invoiceLifecycle,
  invoiceListItem,
  invoicePosted,
  invoiceResource,
  invoiceUpdateInput,
  sendInvoiceAction
} from './example.ts';
