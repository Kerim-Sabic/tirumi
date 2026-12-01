/**
 * Detailed reports: typed calls to the manager-only report functions of
 * supabase/migrations/20261225000100_reports.sql, and their hooks. Every function checks that the caller manages
 * this restaurant; nothing here writes except the note that an export was downloaded.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { newIdempotencyKey } from '@/contracts/idempotency';
import type { AccountantPack, Channels, DeliveryReport, Exceptions, Heat, Sales, TablesReport, Tips } from './model';

export const REPORT_KEYS = {
  all: ['reports'] as const,
  heat: (weeks: number) => ['reports', 'heat', weeks] as const,
  sales: (from: string, to: string) => ['reports', 'sales', from, to] as const,
  exceptions: (from: string, to: string) => ['reports', 'exceptions', from, to] as const,
  tips: (from: string, to: string) => ['reports', 'tips', from, to] as const,
  tables: (from: string, to: string) => ['reports', 'tables', from, to] as const,
  channels: (from: string, to: string) => ['reports', 'channels', from, to] as const,
  delivery: (from: string, to: string) => ['reports', 'delivery', from, to] as const,
  accountant: (from: string, to: string) => ['reports', 'accountant', from, to] as const,
};

/** Untyped on purpose: the generated types grew past TS's instantiation depth (see rpcJson in guest-api). */
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await call.call(supabase, fn, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

export const fetchHeat = (weeks = 4) => rpc<Heat>('reports_heat', { _weeks: weeks });
export const fetchSales = (from: string, to: string) => rpc<Sales>('reports_sales', { _from: from, _to: to });
export const fetchExceptions = (from: string, to: string) => rpc<Exceptions>('reports_exceptions', { _from: from, _to: to });
export const fetchTips = (from: string, to: string) => rpc<Tips>('reports_tips', { _from: from, _to: to });
export const fetchTables = (from: string, to: string) => rpc<TablesReport>('reports_tables', { _from: from, _to: to });
export const fetchChannels = (from: string, to: string) => rpc<Channels>('reports_channels', { _from: from, _to: to });
export const fetchDelivery = (from: string, to: string) => rpc<DeliveryReport>('reports_delivery', { _from: from, _to: to });
export const fetchAccountant = (from: string, to: string) => rpc<AccountantPack>('reports_accountant', { _from: from, _to: to });

/** Notes in the audit trail that this manager downloaded an export (the file itself is made in the browser). */
export const logExport = (kind: string, from: string, to: string, format: 'csv' | 'xlsx') =>
  rpc<{ logged: boolean }>('reports_log_export', { _kind: kind, _from: from, _to: to, _format: format, _idempotency_key: newIdempotencyKey() });

const STALE = { staleTime: 30_000, refetchOnWindowFocus: false } as const;

export const useHeat = (weeks = 4) => useQuery({ queryKey: REPORT_KEYS.heat(weeks), queryFn: () => fetchHeat(weeks), ...STALE });
export const useSales = (from: string, to: string) => useQuery({ queryKey: REPORT_KEYS.sales(from, to), queryFn: () => fetchSales(from, to), ...STALE });
export const useExceptions = (from: string, to: string) => useQuery({ queryKey: REPORT_KEYS.exceptions(from, to), queryFn: () => fetchExceptions(from, to), ...STALE });
export const useTips = (from: string, to: string) => useQuery({ queryKey: REPORT_KEYS.tips(from, to), queryFn: () => fetchTips(from, to), ...STALE });
export const useTablesReport = (from: string, to: string) => useQuery({ queryKey: REPORT_KEYS.tables(from, to), queryFn: () => fetchTables(from, to), ...STALE });
export const useChannels = (from: string, to: string) => useQuery({ queryKey: REPORT_KEYS.channels(from, to), queryFn: () => fetchChannels(from, to), ...STALE });
export const useDeliveryReport = (from: string, to: string) => useQuery({ queryKey: REPORT_KEYS.delivery(from, to), queryFn: () => fetchDelivery(from, to), ...STALE });
export const useAccountant = (from: string, to: string, enabled = true) => useQuery({ queryKey: REPORT_KEYS.accountant(from, to), queryFn: () => fetchAccountant(from, to), enabled, ...STALE });

/** The browser's download of a file made here: bytes or text, with a byte-order mark on text so Excel reads č, ć, š, ž, đ. */
export function downloadFile(name: string, data: string | Uint8Array, mime: string): void {
  const parts: BlobPart[] = typeof data === 'string' ? ['﻿', data] : [data as unknown as BlobPart];
  const blob = new Blob(parts, { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export const CSV_MIME = 'text/csv;charset=utf-8';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
