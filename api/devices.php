<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/devices.php';

header('X-Content-Type-Options: nosniff');
$user = require_auth();
$action = $_GET['action'] ?? '';

if ($action === 'register') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $uuid = trim((string)($in['device_uuid'] ?? ''));
    if (!preg_match('/^[a-f0-9-]{36}$/i', $uuid)) $uuid = uuid_v4();
    $name = clean_name((string)($in['device_name'] ?? 'My Device'));
    $type = preg_replace('/[^a-z]/', '', strtolower((string)($in['device_type'] ?? 'desktop'))) ?: 'desktop';
    $browser = clean_name((string)($in['browser'] ?? 'Browser'), 80);
    $device = db_device_mark_seen((int)$user['id'], $uuid, $name, $type, $browser);
    json_response(['ok'=>true,'device'=>$device]);
}

if ($action === 'list') {
    require_method('GET');
    $exclude = trim((string)($_GET['exclude'] ?? ''));
    $devices = db_list_devices((int)$user['id'], $exclude);
    json_response(['ok'=>true,'devices'=>$devices, 'server_time'=>now_utc()]);
}

if ($action === 'heartbeat') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $uuid = trim((string)($in['device_uuid'] ?? ''));
    $dev = db_get_device_for_user($uuid, (int)$user['id']);
    if (!$dev) json_response(['ok'=>false,'error'=>'Unknown device'], 404);
    $name = isset($in['device_name']) ? clean_name((string)$in['device_name']) : $dev['device_name'];
    $type = isset($in['device_type']) ? (preg_replace('/[^a-z]/','',strtolower((string)$in['device_type'])) ?: $dev['device_type']) : $dev['device_type'];
    $browser = isset($in['browser']) ? clean_name((string)$in['browser'], 80) : $dev['browser'];
    db_device_mark_seen((int)$user['id'], $uuid, $name, $type, $browser);
    json_response(['ok'=>true]);
}

if ($action === 'rename') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $uuid = trim((string)($in['device_uuid'] ?? ''));
    $name = clean_name((string)($in['device_name'] ?? ''));
    $dev = db_get_device_for_user($uuid, (int)$user['id']);
    if (!$dev) json_response(['ok'=>false,'error'=>'Unknown device'], 404);
    db()->prepare('UPDATE devices SET device_name=?, updated_at=? WHERE id=?')->execute([$name, now_utc(), (int)$dev['id']]);
    json_response(['ok'=>true,'device_name'=>$name]);
}

json_response(['ok'=>false,'error'=>'Unknown action'], 404);
