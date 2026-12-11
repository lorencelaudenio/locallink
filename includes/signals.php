<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/bootstrap.php';

function db_enqueue_signal(int $transferId, string $fromRole, string $toRole, string $type, array $payload): void {
    $stmt = db()->prepare('INSERT INTO signals (transfer_id, from_role, to_role, type, payload_json, created_at) VALUES (?,?,?,?,?,?)');
    $stmt->execute([$transferId, $fromRole, $toRole, $type, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), now_utc()]);
}

function db_poll_signals(int $transferId, string $toRole, int $afterId, int $limit): array {
    $sql = "SELECT s.id, s.type, s.payload_json, s.created_at, t.transfer_uuid
            FROM signals s JOIN transfer_requests t ON t.id = s.transfer_id
            WHERE s.transfer_id = ? AND s.to_role = ? AND s.id > ? AND s.consumed_at IS NULL ORDER BY s.id ASC LIMIT $limit";
    $stmt = db()->prepare($sql);
    $stmt->execute([$transferId, $toRole, $afterId]);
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
        ];
    }, $rows);
}
