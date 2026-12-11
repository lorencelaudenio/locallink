<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/bootstrap.php';

function db_create_transfer(int $senderUserId, int $senderDeviceId, int $receiverUserId, int $receiverDeviceId, array $files): array {
    $transferUuid = uuid_v4();
    $total = 0;
    foreach ($files as $f) $total += max(0, (int)($f['size'] ?? 0));
    $count = count($files);
    $meta = json_encode(array_values($files), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $stmt = db()->prepare('INSERT INTO transfer_requests (transfer_uuid, sender_user_id, sender_device_id, receiver_user_id, receiver_device_id, status, total_size, file_count, files_meta_json, method, created_at, updated_at) VALUES (?,?,?,?,?, "pending", ?, ?, ?, "Direct Local Wi-Fi", ?, ?)');
    $now = now_utc();
    $stmt->execute([$transferUuid, $senderUserId, $senderDeviceId, $receiverUserId, $receiverDeviceId, $total, $count, $meta, $now, $now]);
    $id = (int)db()->lastInsertId();
    $ins = db()->prepare('INSERT INTO transfer_files (transfer_id, original_name, file_size, file_type, relative_path, created_at) VALUES (?,?,?,?,?,?)');
    foreach ($files as $f) {
        $ins->execute([$id, mb_substr((string)($f['name'] ?? 'file'), 0, 255), max(0, (int)($f['size'] ?? 0)), mb_substr((string)($f['type'] ?? ''), 0, 120), mb_substr((string)($f['path'] ?? ''), 0, 500), $now]);
    }
    // pairing token for QR/code flow
    $token = bin2hex(random_bytes(16));
    db()->prepare('INSERT INTO pairing_tokens (transfer_id, token, expires_at, created_at) VALUES (?,?, (UTC_TIMESTAMP() + INTERVAL 15 MINUTE), ?)')->execute([$id, $token, $now]);
    return ['id' => $id, 'transfer_uuid' => $transferUuid, 'pairing_token' => $token];
}

function db_get_transfer_for_user(string $transferUuid, int $userId): ?array {
    $stmt = db()->prepare('SELECT tr.*, sd.device_name AS sender_name, sd.device_uuid AS sender_uuid, rd.device_name AS receiver_name, rd.device_uuid AS receiver_uuid
        FROM transfer_requests tr
        JOIN devices sd ON sd.id = tr.sender_device_id
        JOIN devices rd ON rd.id = tr.receiver_device_id
        WHERE tr.transfer_uuid = ? AND (tr.sender_user_id = ? OR tr.receiver_user_id = ?) LIMIT 1');
    $stmt->execute([$transferUuid, $userId, $userId]);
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

function db_list_transfers(int $userId, string $direction, array $filters, int $page, int $perPage): array {
    $where = ['t.' . ($direction === 'sent' ? 'sender_user_id' : 'receiver_user_id') . ' = ?'];
    $params = [$userId];
    if (!empty($filters['status'])) { $where[] = 't.status = ?'; $params[] = $filters['status']; }
    if (!empty($filters['q'])) { $where[] = 'EXISTS (SELECT 1 FROM transfer_files f WHERE f.transfer_id=t.id AND f.original_name LIKE ?)'; $params[] = '%' . $filters['q'] . '%'; }
    if (!empty($filters['from'])) { $where[] = 't.created_at >= ?'; $params[] = $filters['from'] . ' 00:00:00'; }
    if (!empty($filters['to'])) { $where[] = 't.created_at <= ?'; $params[] = $filters['to'] . ' 23:59:59'; }
    $whereSql = implode(' AND ', $where);
    $countStmt = db()->prepare("SELECT COUNT(*) AS c FROM transfer_requests t WHERE $whereSql");
    $countStmt->execute($params);
    $total = (int)$countStmt->fetch()['c'];
    $offset = ($page - 1) * $perPage;
    $sql = "SELECT t.transfer_uuid, t.status, t.total_size, t.file_count, t.method, t.created_at, t.completed_at, t.duration_seconds, t.failure_reason,
                   sd.device_name AS sender_name, rd.device_name AS receiver_name,
                   (SELECT original_name FROM transfer_files f WHERE f.transfer_id=t.id ORDER BY f.id ASC LIMIT 1) AS first_file_name
            FROM transfer_requests t
            JOIN devices sd ON sd.id=t.sender_device_id
            JOIN devices rd ON rd.id=t.receiver_device_id
            WHERE $whereSql ORDER BY t.created_at DESC LIMIT $perPage OFFSET $offset";
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return ['items' => $stmt->fetchAll(), 'total' => $total, 'page' => $page, 'per_page' => $perPage];
}

function db_dashboard_stats(int $userId): array {
    $pdo = db();
    $out = [];
    $q = function(string $sql, array $p = []) use ($pdo) {
        $s = $pdo->prepare($sql); $s->execute($p); return $s->fetch();
    };
    $out['sent_count'] = (int)$q('SELECT COUNT(*) c FROM transfer_requests WHERE sender_user_id=? AND status="completed"', [$userId])['c'];
    $out['received_count'] = (int)$q('SELECT COUNT(*) c FROM transfer_requests WHERE receiver_user_id=? AND status="completed"', [$userId])['c'];
    $out['sent_bytes'] = (int)$q('SELECT COALESCE(SUM(total_size),0) s FROM transfer_requests WHERE sender_user_id=? AND status="completed"', [$userId])['s'];
    $out['received_bytes'] = (int)$q('SELECT COALESCE(SUM(total_size),0) s FROM transfer_requests WHERE receiver_user_id=? AND status="completed"', [$userId])['s'];
    $out['active_count'] = (int)$q("SELECT COUNT(*) c FROM transfer_requests WHERE (sender_user_id=? OR receiver_user_id=?) AND status IN ('pending','accepted','connecting','transferring')", [$userId,$userId])['c'];
    return $out;
}
