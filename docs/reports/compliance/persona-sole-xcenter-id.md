# Sole X-Center ID sign-in — 30 November 2026

Scope includes the Studio sign-in UI, session and owner mapping, workspace
migration, deletion authorization, and connected and local browser flows.
Relevant requirements are UADS-SEC-001, UADS-QA-001 and UADS-OPS-001.

- Node and SQLite: 42 tests passed. The managed SDK provider was simulated for
  authorization completion and storage. The tests verify browser-bound callback
  consumption, rejection of replay, stable workspace owner IDs across sign-ins,
  in-place migration with session revocation, private settings and portable
  export, and removal of legacy credential routes. A second browser that declines
  data access cannot inherit or replace the first browser’s consent. Signing out
  removes only that browser’s saved grant.
- Chrome with the local development server: the connected workspace passed image
  upload, publish, public form and rollback using an isolated session fixture.
  Chrome touch emulation passed mobile navigation label editing and reload
  persistence. The sign-in dialog showed only X-Center ID and local editing
  remained available when the provider was unconfigured.
- TypeScript, formatting, UADS structure (18 declarations) and the npm production
  dependency audit passed. The Vite-based tests warned about the missing base
  TypeScript config for the separate Expo starter.
- The live health endpoint reported `998b4ebcf25d5c93a5ed009bec2452c0da795017`.
  The public callback still returned 404. Neither the known overlay route nor
  the verified host's LAN route to the guest provided management access.
  No production change, native build, provider consent, real hardware sign-in,
  remote sync or remote Files write was verified.
- The registered client started authorization with `offline_access` and the exact
  production callback. HTTP 303 establishes request acceptance. It does not
  demonstrate consent, issuance, or successful renewal.
- Before promotion, verify the production legacy-owner inventory and backup.
  An unmigrated owner can use a still-valid legacy browser session to migrate.
  Unknown provider subjects are held while any legacy workspace remains.
