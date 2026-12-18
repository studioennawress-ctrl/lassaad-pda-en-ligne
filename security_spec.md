# Security Specification — Ste Zitouni Frères PDA & Cloud Multi-Téléphones

## 1. Data Invariants & Master Gate Architecture
1. **Bootstrapped Super Admin Identity**: `studioennawress@gmail.com` with `request.auth.token.email_verified == true` is the bootstrapped Super Admin (`isBootstrappedAdmin()`), supplemented by `/admins/{uid}`.
2. **Master Gate Parent Containment**: Every operational collection (`/depots`, `/appUsers`, `/products`, `/clients`, `/orders`, `/invoices`, `/payments`, `/stockEntries`, `/stockMovements`, `/caisseFloats`, `/deviceSessions`) lives inside `/workspaces/{workspaceId}` (`zitouni-main`) and verifies parent workspace existence and membership via `get(/databases/$(database)/documents/workspaces/$(workspaceId))` on `get`, `create`, `update`, and `delete`.
3. **Zero-Trust Query Enforcement**: Every `allow list` rule evaluates `resource.data` directly (`isBootstrappedAdmin()` OR `isVerifiedUser() && (resource.data.ownerUid == request.auth.uid || request.auth.token.email in resource.data.allowedEmails)`), with zero `get()` or `exists()` calls inside `allow list` and zero blanket `isSignedIn()` reads.
4. **Immutable Audit & Ownership Fields**: `id`, `ownerUid`, and `serverCreatedAt` are immutable once created (`incoming().field == existing().field`).
5. **Temporal Integrity**: `serverCreatedAt == request.time` on `create` and `serverUpdatedAt == request.time` on both `create` and `update`.
6. **PII & Credential Isolation**: Client contacts (`phone`, `address`, `matriculeFiscal`), operator accounts (`appUsers`), and company configuration are readable and writable only by verified workspace members and admins—never unauthenticated or non-member signed-in users.
7. **Terminal State Locking**: Cancelled invoices (`status == 'CANCELLED'`) and cancelled orders (`status == 'CANCELLED'`) cannot be modified by non-admin members.
8. **Path Variable & Payload Size Hardening**: All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), and every string and array field enforces explicit `.size()` boundaries.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `/workspaces/zitouni-main/products/prod-1` with `auth = null`.
2. **Email Spoofing (`email_verified: false`)**: Read/write as `email: "studioennawress@gmail.com"` with `email_verified: false`.
3. **Non-Member Authenticated Read (PII Leak)**: Verified external user (`attacker@gmail.com`) attempts `get` on `/workspaces/zitouni-main/clients/client-1`.
4. **Blanket List Query Scraping**: External verified user queries `/workspaces/zitouni-main/invoices` without matching `allowedEmails` on `resource.data`.
5. **Shadow / Ghost Field Injection**: Member creates a `Product` with an extra undeclared field `{ ..., isAdminOverride: true }`.
6. **Admin Self-Escalation**: Non-admin member attempts to create `/admins/{uid}` to grant themselves Super Admin privileges.
7. **ID Poisoning (Resource Exhaustion)**: Member creates `/workspaces/zitouni-main/products/<200-char-invalid-id!@#>` violating `isValidId()`.
8. **Identity Spoofing on Create**: Member creates a `Payment` setting `ownerUid` to another user's UID (`"victim-uid"`).
9. **Immutable Field Mutation**: Member updates an existing `Invoice` changing `ownerUid` or `serverCreatedAt`.
10. **Client-Forged Server Timestamp**: Member creates an `Order` with `serverCreatedAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
11. **Terminal State Bypass**: Non-admin member attempts to edit `totalTTC` or `status` of an already `CANCELLED` invoice.
12. **Privilege Escalation via Config/Users**: Non-admin member attempts to overwrite `/workspaces/zitouni-main` (`allowedEmails` / `config`) or modify `/workspaces/zitouni-main/appUsers/{userId}`.
