# X-Center ID in Persona Studio

Local editing and downloads remain available without signing in. X-Center ID
is the sole sign-in and enrollment service. Persona keeps an internal workspace
owner ID for drafts, assets, and publications. A first successful sign-in creates
a workspace only if enrollment is open and all older workspaces have been
reconciled. Later sign-ins resolve that same owner ID by validated issuer and
subject. Email and display name never establish or transfer ownership.

### Moving existing workspaces

In a browser with an existing Persona session, open Settings and select
**Move this workspace to X-Center ID**. Complete the provider flow with the
intended X-Center account. Persona keeps the existing owner ID and related
records, replaces the browser session, and revokes other legacy sessions for that
owner. One subject may own one workspace. A subject already assigned to a
workspace cannot take over a different one.

Before promoting to an existing deployment, inventory unlinked workspaces and
check whether each owner can still open a valid session. Persist a database and
uploads backup and verify its restore. If an owner has lost all sessions, pause
promotion pending verified recovery. Never assign an unknown workspace by email
or reset credentials as a migration shortcut. A replacement workspace cannot be
created while unresolved legacy owners remain, so an older workspace cannot be
silently duplicated. `REGISTRATION_OPEN=false` also disables new workspaces and
still permits sign-in to an existing mapped workspace.

## Profile

Settings reads the signed-in user's name and username from X-Center ID. The
backend checks that the returned subject matches the linked workspace owner.
Photos are served through an authenticated, non-cacheable JPEG endpoint. The
browser gets a same-origin URL and the backend keeps the issuer token private.
An unavailable profile leaves the saved display name and account link usable.

## Settings, portfolios and files

Use **Manage account & data** on the managed account card to access sync,
export to Files, inspect or revoke Persona browser sessions, and sign out.
The workspace shortcut opens Settings for signed-in users.

- **Settings sync** saves or restores appearance and automatic update checking.
  The user selects the direction and confirms replacement of an existing copy.
- **Portfolio copies** store private portfolio documents. The provider checks the
  expected revision on writes. Users can browse saved copies and restore a
  separate draft with the normal account-owned asset validation. Referenced
  media remains in the original Studio workspace. For a portable copy with
  media, save the editable project ZIP.
- **Save to Files** writes the static or editable ZIP to the root of the user’s
  X-Center ID Files on explicit request. Existing exports remain available.
  The SDK uses chunked transfer for ZIPs above 2 MiB. Retrying from the UI starts
  a new upload. Interrupted-transfer recovery and cross-instance media restore
  are open work.
- **Service records** use the verified-app SDK and a separate database key.
  After verifying a hosted deployment, run
  `npx tsx src/server/xcenter-service.ts` with the exact `BUILD_COMMIT`,
  `PERSONA_DEPLOYMENT_ENV`, `XCENTER_CLIENT_ID`, and protected
  `XCENTER_DATABASE_KEY` configured. It writes a private deployment record
  keyed by environment and commit and verifies an existing matching record on
  retries. Portfolio data, submissions and credentials stay out of service records.

## Configuration and validation

Use the active confidential Website backend registration and exact return URL
`https://persona.xcenter.it/api/account/callback`. Configure `XCENTER_CLIENT_ID`,
`XCENTER_CLIENT_SECRET`, `XCENTER_REDIRECT_URI` and a stable, independently
generated 32-byte base64 `PERSONA_XCENTER_STORAGE_KEY` on the backend. Keep values
in protected deployment configuration. Preserve the storage key with encrypted
backups and restrict access to it independently of the Studio database. The
callback must be served over HTTPS by Persona and its query must be omitted
from proxy logs. The X-Center Nginx example includes that rule.

The backend SDK handles authorization code exchange with PKCE and validates
the identity. Persona stores a short-lived transaction and consumes it once.
A protected callback cookie binds the flow to the initiating browser. Migration
also requires the original unexpired Persona session. Each Persona session has a separately encrypted provider grant. Browsers using
the same account retain their own consent. Browser JavaScript receives no
provider tokens. X-Center ID presents the Stay signed in option. A returned
refresh token permits a Persona session of up to 14 days. Otherwise the session
ends when its access token expires. Persona uses the managed SDK to renew on
authenticated activity near expiry. The encrypted token is replaced atomically.
A rejected refresh or lost reply ends that browser session without a retry.
Signing out or revoking a browser session deletes its saved grant and preserves
the workspace association. Persona does not expose a disconnect or identity-change
operation. Workspace deletion requires a recent X-Center session and explicit
confirmation. X-Center ID itself and any saved files remain in the provider.

See [the managed SDK data guide](https://github.com/Xarber/xcenter-id-sdk/blob/57c4930abe34003dfb74923ec823ef6245a985ce/docs/DATA_CLIENTS.md)
and [hosted developer documentation](https://id.xcenter.it/docs).
