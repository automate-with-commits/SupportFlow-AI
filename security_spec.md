# SupportFlow AI Security Specification (Phase 0)

## 1. Core Data Invariants
1. **Tenant Isolation**: Every workspace record (`knowledgeEntries`, `documents`, `conversations`, `messages`, `customers`, `leads`, `tickets`, `ticketMessages`, `automationRules`, `automationLogs`, `notifications`, `auditLogs`, `settings/*`) belongs strictly to `/workspaces/{workspaceId}` and is accessible only to active members of that workspace (`/workspaces/{workspaceId}/members/{uid}`) or verified platform admins.
2. **Identity Integrity**: Users can only read/write their own `/users/{uid}` profile (`request.auth.uid == userId`), and cannot self-assign platform admin privileges or modify immutable `uid` / `createdAt` fields.
3. **RBAC Enforcement**:
   - `OWNER`: Full workspace management, billing, team invites/roles, settings, and all operational modules.
   - `ADMIN`: Manage conversations, customers, leads, knowledge base, automations, and tickets.
   - `AGENT`: View/reply to conversations, manage permitted tickets, and add internal notes; cannot alter workspace settings, billing, or team roles.
4. **Temporal & Schema Integrity**: Every document enforces strict `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, string `.size()` limits, `isValidId(...)` path checks, and server-verified `request.time` timestamps.

## 2. Adversarial "Dirty Dozen" Rejection Payloads
1. Cross-tenant read/write from Workspace A member targeting `/workspaces/ws_B/customers/c1` -> `PERMISSION_DENIED`.
2. Shadow field injection (`{ ...validEntry, isAdmin: true }`) -> `PERMISSION_DENIED` (`hasOnly` blocks unknown fields).
3. Unverified email spoofing (`email: "automate-with@arvononline.org", email_verified: false`) -> `PERMISSION_DENIED`.
4. Oversized ID poisoning (`docId` > 128 chars or containing `/`) -> `PERMISSION_DENIED` (`isValidId`).
5. Privilege escalation by an `AGENT` attempting to update `/workspaces/{wsId}/members/{uid}` role to `OWNER` -> `PERMISSION_DENIED`.
6. Client-spoofed `createdAt` or `updatedAt` timestamp != `request.time` -> `PERMISSION_DENIED`.
7. Modifying immutable `ownerId` or `workspaceId` during document update -> `PERMISSION_DENIED`.
8. Blanket list query on `/users` or `/demoRequests` by non-admin user -> `PERMISSION_DENIED`.
9. Reopening or mutating a closed/terminal audit log -> `PERMISSION_DENIED`.
10. Unauthenticated write to `/workspaces/{wsId}/conversations/{id}` -> `PERMISSION_DENIED`.
11. `AGENT` attempting to delete `/workspaces/{wsId}/knowledgeEntries/{entryId}` -> `PERMISSION_DENIED`.
12. Creating a `WorkspaceMember` doc with mismatched `workspaceId` != path `workspaceId` -> `PERMISSION_DENIED`.
