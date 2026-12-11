# LocalLink

Hybrid online + local Wi-Fi file transfer web app.

- Online server (PHP/MySQL): auth, device presence, signaling, transfer requests, history metadata only.
- Local network (browser WebRTC DataChannel): actual file bytes move directly device-to-device.
- No file upload endpoint. No cloud relay. Relay ICE candidates are blocked and transfers fail closed if a direct path cannot be verified.

## Stack
- PHP 8.2+
- MySQL / MariaDB
- Vanilla HTML/CSS/JS
- WebRTC DataChannel + STUN (discovery only)

## Setup
1. Create DB and tables:
   - import `database/schema.sql`
2. Configure DB env vars (or edit `config/config.php`):
   - `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`
   - optional `APP_BASE_URL`
3. Serve project root with PHP:
   - `php -S 0.0.0.0:8080 router.php`
4. Open site on two devices on the same Wi-Fi and sign in with the same account.

## Notes / limits
- Browser-based discovery is account/session based (registered devices), not LAN scanning.
- File bytes never pass through PHP endpoints; signaling payloads are size-limited and reject file data keys.
- Receiver chooses a destination folder via File System Access API when supported; otherwise files save as browser downloads.
- For real cross-device WebRTC reliability, serve over HTTPS (or localhost). Most browsers restrict/limit WebRTC in insecure contexts.
- STUN is used only for connectivity discovery. TURN is intentionally not used.

## Manual test checklist
- [ ] Two devices register and appear
- [ ] Send request -> receiver sees accept/reject
- [ ] Accept establishes direct WebRTC connection
- [ ] Transfer progress/speed/ETA update
- [ ] File saved on receiver device
- [ ] History row created with metadata only
- [ ] No server endpoint stores file contents
- [ ] Relay candidates blocked; failed direct path shows clear error
