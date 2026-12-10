#!/usr/bin/env bun

/**
 * check-contracts: CI gate for ADR-0004 contract compliance
 *
 * Enforced rules:
 * 1. Every zod schema field must have .describe() (MCP tool descriptions)
 * 2. No z.any() or z.unknown() in contracts (not generable for Kotlin, vague for agents)
 *
 * Exit codes:
 * - 0: all checks pass
 * - 1: violations found
 *
 * Runs from CI/package.json scripts; use via:
 *   bun scripts/check-contracts.ts
 */

import { z } from 'zod';

interface CheckResult {
  pass: boolean;
  errors: string[];
  warnings: string[];
}

const result: CheckResult = {
  pass: true,
  errors: [],
  warnings: []
};

// ============================================================================
// Helper: Inspect zod schema for describe() and z.any()
// ============================================================================

function getDescription(schema: z.core.$ZodType): string | undefined {
  return z.globalRegistry.get(schema)?.description;
}

/**
 * Check if a zod schema has proper descriptions on all fields.
 * Recursively inspects nested schemas.
 */
function checkSchemaDescriptions(schema: z.core.$ZodType, path: string): string[] {
  const issues: string[] = [];

  // Check for z.any() or z.unknown() anywhere in the schema
  if (schema instanceof z.ZodAny || schema instanceof z.ZodUnknown) {
    issues.push(`  z.any() or z.unknown() at ${path} (not allowed)`);
  }

  // For object schemas, check each field
  if (schema instanceof z.ZodObject) {
    for (const [fieldName, fieldSchema] of Object.entries<z.core.$ZodType>(schema.shape)) {
      const fieldPath = `${path}.${fieldName}`;

      if (!getDescription(fieldSchema)) {
        issues.push(`  Missing .describe() on field at ${fieldPath}`);
      }

      issues.push(...checkSchemaDescriptions(fieldSchema, fieldPath));
    }
  }

  // For array schemas, check the element type
  if (schema instanceof z.ZodArray) {
    issues.push(...checkSchemaDescriptions(schema.element, `${path}[]`));
  }

  // For union/discriminated union, check each option
  if (schema instanceof z.ZodUnion || schema instanceof z.ZodDiscriminatedUnion) {
    schema.options.forEach((opt: z.core.$ZodType, i: number) => {
      issues.push(...checkSchemaDescriptions(opt, `${path}[union${i}]`));
    });
  }

  return issues;
}

// ============================================================================
// Load and check contract files
// ============================================================================

async function checkContractModule() {
  try {
    // Import the contract module to get all exported schemas
    const contractModule = await import('../packages/contract/src/index.ts');

    const schemas: { name: string; schema: z.ZodType }[] = [];

    // Find all exported zod schemas (look for ZodType instances)
    for (const [exportName, exported] of Object.entries(contractModule)) {
      if (exported instanceof z.ZodType) {
        schemas.push({
          name: exportName,
          schema: exported
        });
      }
    }

    console.log(`Checking ${schemas.length} exported schemas in @kongmy-stack/contract...\n`);

    // Check each schema
    for (const { name, schema } of schemas) {
      const issues = checkSchemaDescriptions(schema, name);

      if (issues.length > 0) {
        result.pass = false;
        result.errors.push(`${name}:`);
        result.errors.push(...issues);
      }
    }

    // Also check for z.any() in helper definitions
    const helpers = await import('../packages/contract/src/helpers.ts');
    for (const [exportName, exported] of Object.entries(helpers)) {
      if (exported instanceof z.ZodType) {
        const issues = checkSchemaDescriptions(exported, `helpers.${exportName}`);
        if (issues.length > 0) {
          result.pass = false;
          result.errors.push(`helpers.${exportName}:`);
          result.errors.push(...issues);
        }
      }
    }

    // Also check scalars
    const scalars = await import('../packages/contract/src/scalars.ts');
    for (const [exportName, exported] of Object.entries(scalars)) {
      if (exported instanceof z.ZodType) {
        const issues = checkSchemaDescriptions(exported, `scalars.${exportName}`);
        if (issues.length > 0) {
          result.pass = false;
          result.errors.push(`scalars.${exportName}:`);
          result.errors.push(...issues);
        }
      }
    }
  } catch (err) {
    result.pass = false;
    result.errors.push(
      `Failed to load contract module: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

// ============================================================================
// Main
// ============================================================================

async function main() {
  console.log('═'.repeat(60));
  console.log('Contract Compliance Check (ADR-0004)');
  console.log('═'.repeat(60));
  console.log();

  await checkContractModule();

  console.log();
  if (result.pass) {
    console.log('✓ All contract checks pass');
    console.log('  - All fields have .describe()');
    console.log('  - No z.any() or z.unknown() found');
    console.log();
    process.exit(0);
  } else {
    if (result.errors.length > 0) {
      console.error('✗ Contract violations found (ADR-0004 enforcement):');
      console.error();
      for (const e of result.errors) console.error(e);
      console.error();
    }

    if (result.warnings.length > 0) {
      console.warn('Warnings:');
      for (const w of result.warnings) console.warn(w);
      console.warn();
    }

    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
