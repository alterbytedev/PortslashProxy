-- A platform that has been in use for years. A page that is fast with ten rows
-- can be slow with this. A new table gets rows here too: a test checks it.

INSERT INTO "User" (id, name, email, email_verified, "createdAt", "updatedAt")
SELECT 'u' || n, 'Person ' || n, 'person' || n || '@example.com', n % 10 > 0, now() - n * interval '1 hour', now()
FROM generate_series(1, 20000) n;

INSERT INTO "Account" (id, "accountId", "providerId", "userId", password, "updatedAt")
SELECT 'a' || n, 'u' || n, 'credential', 'u' || n, 'none', now() FROM generate_series(1, 20000) n;

INSERT INTO "Session" (id, "expiresAt", token, "updatedAt", "userId")
SELECT 's' || n, now() + interval '5 days', 'token' || n, now(), 'u' || (n % 20000 + 1) FROM generate_series(1, 40000) n;

INSERT INTO "PushSubscription" (id, "userId", "sessionId", endpoint, p256dh, auth)
SELECT 'd' || n, 'u' || (n % 20000 + 1), 's' || n, 'https://fcm.googleapis.com/fcm/send/' || n, 'key', 'key' FROM generate_series(1, 40000) n;

INSERT INTO "Verification" (id, identifier, value, "expiresAt", "updatedAt")
SELECT 'v' || n, 'reset-password:' || n, 'u' || n, now() + interval '1 hour', now() FROM generate_series(1, 2000) n;

INSERT INTO "RateLimit" (key, count, "resetAt") SELECT 'old:' || n, 1, now() + interval '1 hour' FROM generate_series(1, 5000) n;
INSERT INTO "SiteConfig" (id, "updatedAt") VALUES ('site', now());
INSERT INTO "EmailConfig" (id, host, port, "user", pass, "from", "updatedAt") VALUES ('email', 'smtp.example.com', 587, 'u', 'p', 'noreply@example.com', now());

INSERT INTO "Notification" (id, "userId", title, href, "createdAt")
SELECT 'n' || n, CASE WHEN n % 20 = 0 THEN (SELECT id FROM "User" WHERE "superAdmin" LIMIT 1) ELSE 'u' || (n % 15000 + 1) END,
       'Something happened', '/dashboard?from=' || n, now() - n * interval '1 minute'
FROM generate_series(1, 100000) n;

INSERT INTO "SecurityEvent" (id, action, email, "createdAt")
SELECT 'se' || n, 'sign-in', 'person' || (n % 20000 + 1) || '@example.com', now() - n * interval '1 minute' FROM generate_series(1, 100000) n;

INSERT INTO "ErrorIssue" (id, fingerprint, source, name, message, location, count, "firstSeenAt", "lastSeenAt")
SELECT 'e' || n, 'f' || n, CASE WHEN n % 2 = 0 THEN 'server' ELSE 'browser' END, 'TypeError', 'Cannot read ' || n, 'src/app/page.tsx:' || n, 50,
       now() - interval '20 days', now() - n * interval '10 minutes'
FROM generate_series(1, 500) n;
INSERT INTO "ErrorEvent" (id, "issueId", code, kind, path, stack, "userId", "createdAt")
SELECT 'ee' || n, 'e' || (n % 500 + 1), lpad(to_hex(n), 8, '0'), 'page', '/dashboard', repeat('at line (src/app/page.tsx:1:1)', 40), 'u' || n, now() - n * interval '1 minute'
FROM generate_series(1, 10000) n;

INSERT INTO "TwoFactor" (id, secret, "backupCodes", "userId")
SELECT 'tf' || n, 'secret' || n, 'codes', 'u' || n FROM generate_series(1, 5000) n;
INSERT INTO "Passkey" (id, "publicKey", "userId", "credentialID", counter, "deviceType", "backedUp", "createdAt")
SELECT 'pk' || n, 'key', 'u' || (n % 5000 + 1), 'credential' || n, 0, 'singleDevice', false, now() FROM generate_series(1, 8000) n;

ANALYZE;
