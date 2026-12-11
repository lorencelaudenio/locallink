<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/bootstrap.php';

function db_make_code(): string {
    for ($i = 0; $i < 20; $i++) {
        $code = strtoupper(rtrim(strtr(base32_encode(random_bytes(5)), '+/', 'XY'), '='));
        $code = substr($code, 0, 8);
        $stmt = db()->prepare('SELECT id FROM transfer_requests WHERE code=? AND expires_at > UTC_TIMESTAMP() LIMIT 1');
        $stmt->execute([$code]);
        if (!$stmt->fetch()) return $code;
    }
    throw new RuntimeException('Could not generate code');
}

function base32_encode(string $data): string {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    foreach (str_split($data) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    $out = '';
    foreach (str_split($bits, 5) as $chunk) {
        if (strlen($chunk) < 5) $chunk = str_pad($chunk, 5, '0');
        $out .= $alphabet[bindec($chunk)];
    }
    return $out;
}

function db_create_transfer(string $senderName, array $files): array {
    $transferUuid = uuid_v4();
    $senderKey = bin2hex(random_bytes(16));
    $code = db_make_code();
    $total = 0;
    foreach ($files as $f) $total += max(0, (int)($f['size'] ?? 0));
    $count = count($files);
    $meta = json_encode(array_values($files), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $now = now_utc();
    $stmt = db()->prepare('INSERT INTO transfer_requests (transfer_uuid, code, sender_key, sender_name, status, total_size, file_count, files_meta_json, method, created_at, updated_at, expires_at) VALUES (?,?,?,?, "pending", ?, ?, ?, "Direct Local Wi-Fi", ?, ?, (UTC_TIMESTAMP() + INTERVAL 15 MINUTE))');
    $stmt->execute([$transferUuid, $code, $senderKey, $senderName, $total, $count, $meta, $now, $now]);
    $id = (int)db()->lastInsertId();
    $ins = db()->prepare('INSERT INTO transfer_files (transfer_id, original_name, file_size, file_type, relative_path, created_at) VALUES (?,?,?,?,?,?)');
    foreach ($files as $f) {
        $ins->execute([$id, mb_substr((string)($f['name'] ?? 'file'), 0, 255), max(0, (int)($f['size'] ?? 0)), mb_substr((string)($f['type'] ?? ''), 0, 120), mb_substr((string)($f['path'] ?? ''), 0, 500), $now]);
    }
    return ['id' => $id, 'transfer_uuid' => $transferUuid, 'code' => $code, 'sender_key' => $senderKey];
}

function db_get_transfer(string $transferUuid): ?array {
    $stmt = db()->prepare('SELECT * FROM transfer_requests WHERE transfer_uuid = ? LIMIT 1');
    $stmt->execute([$transferUuid]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function db_get_transfer_by_code(string $code): ?array {
    $stmt = db()->prepare('SELECT * FROM transfer_requests WHERE code = ? AND expires_at > UTC_TIMESTAMP() LIMIT 1');
    $stmt->execute([strtoupper(trim($code))]);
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
    $map = ['failure_reason' => 'failure_reason = ?', 'responded_at' => 'responded_at = ?', 'started_at' => 'started_at = ?', 'completed_at' => 'completed_at = ?', 'duration_seconds' => 'duration_seconds = ?', 'receiver_key' => 'receiver_key = ?', 'receiver_name' => 'receiver_name = ?'];
    foreach ($map as $k => $sql) {
        if (array_key_exists($k, $extra)) { $fields[] = $sql; $params[] = $extra[$k]; }
    }
    $params[] = $transferId;
    $stmt = db()->prepare('UPDATE transfer_requests SET ' . implode(', ', $fields) . ' WHERE id = ?');
    $stmt->execute($params);
}

function db_assert_participant(array $transfer, string $role, string $key): void {
    $ok = ($role === 'sender' && hash_equals((string)$transfer['sender_key'], $key))
        || ($role === 'receiver' && !empty($transfer['receiver_key']) && hash_equals((string)$transfer['receiver_key'], $key));
    if (!$ok) json_response(['ok'=>false,'error'=>'Not allowed'], 403);
}
