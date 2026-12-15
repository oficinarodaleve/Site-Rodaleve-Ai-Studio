# Firestore Security Specification — Gestor Rodaleve

## 1. Data Invariants
1. **Default-Deny Global Net**: All paths not explicitly matched are denied for reads and writes.
2. **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **RBAC Admin Gate**: Administrative privileges require membership in `/databases/$(database)/documents/admins/$(request.auth.uid)` or verified bootstrapped administrator email (`lazarovictor.rodaleve@gmail.com` or `admin@rodaleve.com.br`). No client may self-assign `admin` or `superadmin` unless already an admin or matching a verified bootstrap email.
4. **PII Isolation & Zero Blanket Reads**: `seguradoras_orders` contains customer names and WhatsApp numbers; `get` and `list` are strictly scoped to `isAdmin() || existing().ownerUid == request.auth.uid`. Never allow `isSignedIn()` blanket reads.
5. **Path ID & Schema Strictness**: Every single-document operation validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict `keys().hasAll(...)` + `keys().hasOnly(...)`, `.size()` limits on every string, and `affectedKeys().hasOnly(...)` on every update.
6. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and never change on update; `updatedAt` must equal `request.time` on creation and update; `ownerUid` must match `request.auth.uid` on creation and remain immutable on update.
7. **Terminal State Locking**: Once a `seguradoras_orders` document reaches `status == 'Fechado'`, non-admin updates are blocked (`existing().status != 'Fechado' || isAdmin()`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read on Orders**: `GET /seguradoras_orders/os-1` with `auth = null`.
2. **Unverified Email Admin Spoof**: `CREATE /admins/{uid}` with `email: "admin@rodaleve.com.br"`, `email_verified: false`.
3. **Self-Assigned Privilege Escalation**: `CREATE /admins/{uid}` by non-bootstrapped user `attacker@example.com` with `role: "superadmin"`.
4. **Shadow Ghost Field Injection**: `CREATE /seguradoras_orders/os-2` including an undeclared field `isBypassed: true`.
5. **Owner Spoofing**: `CREATE /seguradoras_orders/os-3` with `ownerUid: "another-uid"`.
6. **ID Poisoning**: `CREATE /seguradoras_orders/invalid..slash$id` or 200-char ID.
7. **String Resource Exhaustion**: `CREATE /seguradoras_orders/os-4` with `notes` > 2000 characters.
8. **Backdated Timestamp Spoofing**: `CREATE /seguradoras_orders/os-5` with `createdAt` not equal to `request.time`.
9. **Immutable `createdAt` Mutation**: `UPDATE /seguradoras_orders/os-1` modifying `createdAt`.
10. **Immutable `ownerUid` Hijack**: `UPDATE /seguradoras_orders/os-1` changing `ownerUid`.
11. **Terminal State Bypass**: `UPDATE /seguradoras_orders/os-closed` by non-admin when `existing.status == "Fechado"`.
12. **Blanket List Query Scraping**: `LIST /seguradoras_orders` without `where('ownerUid', '==', uid)` by a non-admin user.
