# LocalLink

Hybrid online + local Wi-Fi file transfer web app.

- Online server (PHP/MySQL): transfer-code coordination + WebRTC signaling only.
- Local network (browser WebRTC DataChannel): actual file bytes move directly device-to-device.
- No accounts. No device table/list. Pair by transfer code.
- No file upload endpoint. No cloud relay. Relay ICE candidates are blocked and transfers fail closed if a direct path cannot be verified.
- Transfer history is stored locally in your browser (`localStorage`), not on the server.

## Stack
- PHP 8.2+
- MySQL / MariaDB
- Vanilla HTML/CSS/JS
- WebRTC DataChannel + STUN (discovery only)

## Setup
1. Create DB and tables:
   - import `database/schema.sql` (drops/creates transfer+signal tables; no `devices` table)
2. Configure DB:
   - env vars: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` (optional `APP_BASE_URL`), or
   - copy `config/config.local.example.php` to `config/config.local.php` on server and set creds (file is gitignored; deploy won’t overwrite it).
3. Serve project root with PHP:
   - `php -S 0.0.0.0:8080 router.php`
4. Open site on two devices on the same Wi-Fi.

## Flow
1. Sender picks files -> `Create transfer code`.
2. Receiver enters code on Receive page -> sees file list -> Accept.
3. Browser establishes direct WebRTC DataChannel; file bytes transfer locally.
4. History saves in browser localStorage.

## Notes / limits
- Server stores transfer/signaling metadata only (code, status, SDP/ICE signaling payloads). No file bytes.
- Receiver saves files to browser Downloads (default).
- For real cross-device WebRTC, serve over HTTPS.
- STUN is used only for connectivity discovery. TURN is intentionally not used.
