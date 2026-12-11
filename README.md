# LocalLink

Hybrid online + local Wi-Fi file transfer web app.

- Online server (PHP/MySQL): device presence + WebRTC signaling/coordination only.
- Local network (browser WebRTC DataChannel): actual file bytes move directly device-to-device.
- No accounts. No file upload endpoint. No cloud relay. Relay ICE candidates are blocked and transfers fail closed if a direct path cannot be verified.
- Transfer history is stored locally in your browser (`localStorage`), not on the server.

## Stack
- PHP 8.2+
- MySQL / MariaDB
- Vanilla HTML/CSS/JS
- WebRTC DataChannel + STUN (discovery only)

## Setup
1. Create DB and tables:
   - import `database/schema.sql`
2. Configure DB:
   - env vars: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` (optional `APP_BASE_URL`), or
   - copy `config/config.local.example.php` to `config/config.local.php` on server and set creds (file is gitignored; deploy won’t overwrite it).
3. Serve project root with PHP:
   - `php -S 0.0.0.0:8080 router.php`
4. Open site on two devices on the same Wi-Fi.

## Notes / limits
- Browser-based discovery uses devices currently registered on this site (presence rows), not LAN scanning.
- File bytes never pass through PHP endpoints; signaling payloads are size-limited and reject file data keys.
- Receiver chooses a destination folder via File System Access API when supported; otherwise files save as browser downloads.
- For real cross-device WebRTC reliability, serve over HTTPS (or localhost). Most browsers restrict/limit WebRTC in insecure contexts.
- STUN is used only for connectivity discovery. TURN is intentionally not used.

## Manual test checklist
- [ ] Two devices appear in device list
- [ ] Send request -> receiver sees accept/reject
- [ ] Accept establishes direct WebRTC connection
- [ ] Transfer progress/speed/ETA update
- [ ] File saved on receiver device
- [ ] History row appears in browser history (local only)
- [ ] No server endpoint stores file contents
- [ ] Relay candidates blocked; failed direct path shows clear error
