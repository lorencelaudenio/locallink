<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/bootstrap.php';

function db_device_mark_seen(string $deviceUuid, string $name, string $type, string $browser): array {
    $pdo = db();
    $stmt = $pdo->prepare('SELECT id, device_uuid FROM devices WHERE device_uuid = ? LIMIT 1');
    $stmt->execute([$deviceUuid]);
    $row = $stmt->fetch();
    $now = now_utc();
    if ($row) {
        $upd = $pdo->prepare('UPDATE devices SET device_name=?, device_type=?, browser=?, last_seen=?, is_online=1 WHERE id=?');
        $upd->execute([$name, $type, $browser, $now, (int)$row['id']]);
        return ['id' => (int)$row['id'], 'device_uuid' => $deviceUuid];
    }
    $ins = $pdo->prepare('INSERT INTO devices (device_uuid, device_name, device_type, browser, last_seen, is_online, created_at, updated_at) VALUES (?,?,?,?,?,1,?,?)');
    $ins->execute([$deviceUuid, $name, $type, $browser, $now, $now, $now]);
    return ['id' => (int)$pdo->lastInsertId(), 'device_uuid' => $deviceUuid];
}

function db_touch_device(int $deviceId): void {
    $stmt = db()->prepare('UPDATE devices SET last_seen=?, is_online=1 WHERE id=?');
    $stmt->execute([now_utc(), $deviceId]);
}

function db_get_device_by_uuid(string $deviceUuid): ?array {
    $stmt = db()->prepare('SELECT * FROM devices WHERE device_uuid=? LIMIT 1');
    $stmt->execute([$deviceUuid]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function db_list_devices(string $excludeUuid): array {
    $stale = (int)app_config()['app']['device_stale_seconds'];
    // mark stale offline
    db()->prepare("UPDATE devices SET is_online=0 WHERE is_online=1 AND last_seen < (UTC_TIMESTAMP() - INTERVAL ? SECOND)")->execute([$stale]);
    $stmt = db()->prepare('SELECT device_uuid, device_name, device_type, browser, last_seen, is_online FROM devices WHERE device_uuid <> ? ORDER BY is_online DESC, last_seen DESC LIMIT 50');
    $stmt->execute([$excludeUuid]);
    $out = [];
    foreach ($stmt->fetchAll() as $r) {
        $last = strtotime($r['last_seen'] . ' UTC');
        $age = time() - ($last ?: time());
        $status = ((int)$r['is_online'] === 1 && $age <= $stale) ? 'online' : 'offline';
        if ($status === 'online' && $age > 10) $status = 'idle';
        $out[] = [
            'device_uuid' => $r['device_uuid'],
            'device_name' => $r['device_name'],
            'device_type' => $r['device_type'],
            'browser' => $r['browser'],
            'last_seen' => $r['last_seen'],
            'status' => $status,
        ];
    }
    return $out;
}
