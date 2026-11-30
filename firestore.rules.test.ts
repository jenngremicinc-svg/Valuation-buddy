// Security Rule Verification Spec for ValuBridge 409A
// Verifies the "Dirty Dozen" invariants against firestore.rules

export const DIRTY_DOZEN_CASES = [
  { name: 'unauthenticated_read', expected: 'PERMISSION_DENIED' },
  { name: 'unverified_email_create', expected: 'PERMISSION_DENIED' },
  { name: 'cross_tenant_valuation_write', expected: 'PERMISSION_DENIED' },
  { name: 'shadow_field_injection', expected: 'PERMISSION_DENIED' },
  { name: 'oversized_id_poisoning', expected: 'PERMISSION_DENIED' },
  { name: 'spoofed_owner_id', expected: 'PERMISSION_DENIED' },
  { name: 'self_assigned_admin_escalation', expected: 'PERMISSION_DENIED' },
  { name: 'mutate_finalized_valuation', expected: 'PERMISSION_DENIED' },
  { name: 'update_or_delete_audit_log', expected: 'PERMISSION_DENIED' },
  { name: 'forged_client_timestamp', expected: 'PERMISSION_DENIED' },
  { name: 'oversized_string_payload', expected: 'PERMISSION_DENIED' },
  { name: 'unauthorized_collection_list', expected: 'PERMISSION_DENIED' },
];
