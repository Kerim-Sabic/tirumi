/**
 * Audit log entries (docs/architecture/phase1.md 2.10). Reuse public.write_audit().
 * action = '<entity>.<verb>'; amounts in *_minor; never a guest's phone or email;
 * correlation_id = the idempotency key.
 */
export const AUDIT_ACTIONS = [
  'payment.recorded', 'payment.voided', 'refund.recorded', 'line.voided',
  'adjustment.applied', 'adjustment.voided', 'shift.opened', 'shift.closed', 'cash.moved', 'day.closed',
  'modifier_group.saved', 'daypart.saved', 'stock.set',
  'guest.exported', 'guest.erased', 'campaign.sent',
  'fiscal.issued', 'fiscal.failed', 'connector.enabled', 'connector.disabled',
  'permission.granted', 'permission.revoked', 'feature.toggled',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Actions whose RPC must refuse a blank reason. */
export const REASON_REQUIRED: readonly AuditAction[] = [
  'payment.voided', 'refund.recorded', 'line.voided', 'adjustment.applied', 'adjustment.voided', 'cash.moved',
];

export const AUDIT_ACTION_PATTERN = /^[a-z_]+\.[a-z_]+$/;

/** Staff permissions (2.11). The first four every staff member has; the rest are granted. */
export const DEFAULT_STAFF_PERMISSIONS = ['order.take', 'payment.record', 'check.split', 'check.transfer'] as const;
export const GRANTABLE_PERMISSIONS = [
  'line.void', 'discount.apply', 'refund.record', 'payment.void', 'cash.move', 'shift.manage',
  'report.view', 'crm.view', 'crm.export', 'crm.campaign',
] as const;
export type StaffPermission = (typeof DEFAULT_STAFF_PERMISSIONS)[number] | (typeof GRANTABLE_PERMISSIONS)[number];

/** venue_features names (2.11). Fiscal and card_tips are locked: only the platform switches them. */
export const FEATURES = [
  'modifiers', 'waiter_ordering', 'shared_cart', 'crm', 'crm.whatsapp', 'crm.viber', 'crm.email',
  'loyalty', 'discount_codes', 'dayparts', 'stock_86', 'till', 'card_tips', 'connector.pos_api',
  'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring', 'pickup', 'delivery', 'courses', 'waitlist',
] as const;
export type Feature = (typeof FEATURES)[number];
export const isLockedFeature = (f: Feature): boolean => f === 'card_tips' || f.startsWith('fiscal.');
