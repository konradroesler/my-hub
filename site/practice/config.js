// App constants. There is no settings UI (SPEC §10); change defaults here.

// Top-level key of this app in the hub's data.json. No other key is ever read or written.
export const STORE_KEY = 'practice';
export const SCHEMA_VERSION = 1;

// Attachment file names: practice-<exercise-id>-<n>.pdf (SPEC §3.2). The server doesn't check
// this, so every attachment call is validated against it first (SPEC §3.3).
export const ATTACHMENT_NAME = /^practice-[0-9a-f-]{36}-[1-9][0-9]*\.pdf$/;
export const PDF_TYPE = 'application/pdf';
