<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/bootstrap.php';

function db_create_transfer(int $senderDeviceId, int $receiverDeviceId, array $files): array {
    $transferUuid = uuid_v4();
    $total = 0;
    foreach ($files as $f) $total += max(0, (int)($f['size'] ?? 0));
    $count = count($files);
    $meta = json_encode(array_values($files), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $stmt = db()->prepare('INSERT INTO transfer_requests (transfer_uuid, sender_device_id, receiver_device_id, status, total_size, file_count, files_meta_json, method, created_at, updated_at) VALUES (?,?,?, "pending", ?, ?, ?, "Direct Local Wi-Fi", ?, ?)');
    $now = now_utc();
    $stmt->execute([$transferUuid, $senderDeviceId, $receiverDeviceId, $total, $count, $meta, $now, $now]);
    $id = (int)db()->lastInsertId();
    $ins = db()->prepare('INSERT INTO transfer_files (transfer_id, original_name, file_size, file_type, relative_path, created_at) VALUES (?,?,?,?,?,?)');
    foreach ($files as $f) {
        $ins->execute([$id, mb_substr((string)($f['name'] ?? 'file'), 0, 255), max(0, (int)($f['size'] ?? 0)), mb_substr((string)($f['type'] ?? ''), 0, 120), mb_substr((string)($f['path'] ?? ''), 0, 500), $now]);
    }
    $token = bin2hex(random_bytes(16));
    db()->prepare('INSERT INTO pairing_tokens (transfer_id, token, expires_at, created_at) VALUES (?,?, (UTC_TIMESTAMP() + INTERVAL 15 MINUTE), ?)')->execute([$id, $token, $now]);
    return ['id' => $id, 'transfer_uuid' => $transferUuid, 'pairing_token' => $token];
}

function db_get_transfer(string $transferUuid): ?array {
    $stmt = db()->prepare('SELECT tr.*, sd.device_name AS sender_name, sd.device_uuid AS sender_uuid, rd.device_name AS receiver_name, rd.device_uuid AS receiver_uuid
        FROM transfer_requests tr
        JOIN devices sd ON sd.id = tr.sender_device_id
        JOIN devices rd ON rd.id = tr.receiver_device_id
        WHERE tr.transfer_uuid = ? LIMIT 1');
    $stmt->execute([$transferUuid]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function db_transfer_files(int $transferId): array {
    $stmt = db()->prepare('SELECT original_name, file_size, file_type, relative_path FROM transfer_files WHERE transfer_id=? ORDER BY id ASC');
    $stmt->execute([$transferId]);
    return $stmt->fetchAll();
}

function db_update_transfer_status(int $transferId, string $status, array $extra = []): void {
    $fields = ['status = ?', 'updated_at = ?'];
    $params = [$status, now_utc()];
    $map = ['failure_reason' => 'failure_reason = ?', 'responded_at' => 'responded_at = ?', 'started_at' => 'started_at = ?', 'completed_at' => 'completed_at = ?', 'duration_seconds' => 'duration_seconds = ?'];
    foreach ($map as $k => $sql) {
        if (array_key_exists($k, $extra)) { $fields[] = $sql; $params[] = $extra[$k]; }
    }
    $params[] = $transferId;
    $stmt = db()->prepare('UPDATE transfer_requests SET ' . implode(', ', $fields) . ' WHERE id = ?');
    $stmt->execute($params);
}
