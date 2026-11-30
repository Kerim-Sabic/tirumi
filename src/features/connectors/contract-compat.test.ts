/**
 * @vitest-environment node
 *
 * The fiscal contract exists twice: src/contracts/fiscal.ts (the app) and
 * supabase/functions/_shared/fiscal/types.ts (Deno cannot import the app's
 * extension-less modules). types.ts promises that this file makes `tsc` prove
 * the two stay assignable to each other in BOTH directions; a change to one
 * copy that the other does not follow stops the typecheck here.
 */
import { describe, expect, it } from 'vitest';
import * as app from '@/contracts/fiscal';
import * as fn from '../../../supabase/functions/_shared/fiscal/types.ts';
import { ADAPTERS_FOR as REGISTRY_ADAPTERS_FOR } from '../../../supabase/functions/_shared/fiscal/registry.ts';

type Both<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const same = <T extends true>(_: T): void => undefined;

// Types that must be the same shape in both copies.
same<Both<app.FiscalReceiptLine, fn.FiscalReceiptLine>>(true);
same<Both<app.FiscalBuyer, fn.FiscalBuyer>>(true);
same<Both<app.FiscalErrorCategory, fn.FiscalErrorCategory>>(true);
same<Both<app.DeviceCommand, fn.DeviceCommand>>(true);
same<Both<app.DeviceCommandResult, fn.DeviceCommandResult>>(true);
same<Both<app.DeviceArticle, fn.DeviceArticle>>(true);
same<Both<app.IssueContext, fn.IssueContext>>(true);
same<Both<app.StatusContext, fn.StatusContext>>(true);
same<Both<app.FiscalAdapterId, fn.FiscalAdapterId>>(true);
same<Both<app.FiscalJurisdiction, fn.FiscalJurisdiction>>(true);
// FiscalReceiptRequest differs only in its currency type (a union of codes in the app, a string in the functions).
same<Both<Omit<app.FiscalReceiptRequest, 'currency'>, Omit<fn.FiscalReceiptRequest, 'currency'>>>(true);
same<Both<fn.FiscalResult, app.FiscalResult>>(true);
// An adapter written against one copy runs under the other.
const adapterOfFn: fn.FiscalAdapter | null = null as app.FiscalAdapter | null;
const adapterOfApp: app.FiscalAdapter | null = null as fn.FiscalAdapter | null;
void adapterOfFn;
void adapterOfApp;

describe('the two copies of the fiscal contract', () => {
  it('list the same adapters per jurisdiction and the same blocking categories and read-only commands', () => {
    expect(REGISTRY_ADAPTERS_FOR).toEqual(app.ADAPTERS_FOR);
    expect([...fn.BLOCKING_CATEGORIES]).toEqual([...app.BLOCKING_CATEGORIES]);
    expect([...fn.READ_ONLY_COMMANDS]).toEqual([...app.READ_ONLY_COMMANDS]);
    expect([...fn.ADAPTER_RUNS_IN ? Object.keys(fn.ADAPTER_RUNS_IN) : []].sort()).toEqual([...fn.FISCAL_ADAPTER_IDS].sort());
  });

  it('every device command kind the app lists is one the functions can name', () => {
    const kinds: fn.DeviceCommandKind[] = [...app.DEVICE_COMMAND_KINDS];
    expect(kinds).toHaveLength(8);
  });
});
