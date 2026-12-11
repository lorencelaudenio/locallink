<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/bootstrap.php';

function db_enqueue_signal(int $transferId, int $fromDeviceId, int $toDeviceId, string $type, array $payload): void {
    $stmt = db()->prepare('INSERT INTO signals (transfer_id, from_device_id, to_device_id, type, payload_json, created_at) VALUES (?,?,?,?,?,?,?)');
    $stmt->execute([$transferId, $fromDeviceId, $toDeviceId, $type, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), now_utc()]);
}

function db_poll_signals(int $deviceId, ?string $transferUuid, int $afterId, int $limit): array {
    $params = [$deviceId, $afterId];
    $where = 's.to_device_id = ? AND s.id > ? AND s.consumed_at IS NULL';
    if ($transferUuid) {
        $where .= ' AND t.transfer_uuid = ?';
        $params[] = $transferUuid;
    }
    $params[] = $limit;
    $sql = "SELECT s.id, s.type, s.payload_json, s.created_at, t.transfer_uuid, s.from_device_id, fd.device_uuid AS from_device_uuid
            FROM signals s
            JOIN transfer_requests t ON t.id = s.transfer_id
            JOIN devices fd ON fd.id = s.from_device_id
            WHERE $where ORDER BY s.id ASC LIMIT $limit";
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    if ($rows) {
        $ids = array_map(fn($r) => (int)$r['id'], $rows);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $upd = db()->prepare("UPDATE signals SET consumed_at = ? WHERE id IN ($in)");
        $upd->execute(array_merge([now_utc()], $ids));
    }
    return array_map(function($r) {
        return [
            'id' => (int)$r['id'],
            'type' => $r['type'],
            'payload' => json_decode($r['payload_json'], true),
            'created_at' => $r['created_at'],
            'transfer_uuid' => $r['transfer_uuid'],
            'from_device_uuid' => $r['from_device_uuid'],
        ];
    }, $rows);
}
