<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/devices.php';
require_once __DIR__ . '/../includes/transfers.php';
require_once __DIR__ . '/../includes/signals.php';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
$action = $_GET['action'] ?? '';

if ($action === 'poll') {
    require_method('GET');
    $deviceUuid = trim((string)($_GET['device_uuid'] ?? ''));
    $transferUuid = trim((string)($_GET['transfer_uuid'] ?? '')) ?: null;
    $afterId = max(0, (int)($_GET['after_id'] ?? 0));
    $dev = db_get_device_by_uuid($deviceUuid);
    if (!$dev) json_response(['ok'=>false,'error'=>'Unknown device'], 404);
    db_touch_device((int)$dev['id']);
    $limit = (int)app_config()['app']['signal_poll_limit'];
    $signals = db_poll_signals((int)$dev['id'], $transferUuid, $afterId, $limit);
    json_response(['ok'=>true,'signals'=>$signals,'server_time'=>now_utc()]);
}

if ($action === 'send') {
    require_method('POST');
    $in = json_input();
    $deviceUuid = trim((string)($in['device_uuid'] ?? ''));
    $transferUuid = trim((string)($in['transfer_uuid'] ?? ''));
    $type = preg_replace('/[^a-z0-9_\-]/i', '', (string)($in['type'] ?? ''));
    $payload = $in['payload'] ?? null;
    if (!is_array($payload)) json_response(['ok'=>false,'error'=>'Invalid payload'], 422);
    $allowed = ['offer','answer','ice','ice_done','transfer_meta','cancel','error','ping'];
    if (!in_array($type, $allowed, true)) json_response(['ok'=>false,'error'=>'Invalid signal type'], 422);
    $from = db_get_device_by_uuid($deviceUuid);
    $t = db_get_transfer($transferUuid);
    if (!$from || !$t) json_response(['ok'=>false,'error'=>'Not found'], 404);
    $toDeviceId = ((int)$from['id'] === (int)$t['sender_device_id']) ? (int)$t['receiver_device_id'] : (((int)$from['id'] === (int)$t['receiver_device_id']) ? (int)$t['sender_device_id'] : 0);
    if ($toDeviceId === 0) json_response(['ok'=>false,'error'=>'Not a participant'], 403);
    $payloadStr = json_encode($payload);
    if ($payloadStr === false || strlen($payloadStr) > 64000) json_response(['ok'=>false,'error'=>'Payload too large; file data must not go through server'], 413);
    if (isset($payload['fileData']) || isset($payload['chunk']) || isset($payload['bytes'])) {
        json_response(['ok'=>false,'error'=>'File contents are not allowed in signaling'], 422);
    }
    db_enqueue_signal((int)$t['id'], (int)$from['id'], $toDeviceId, $type, $payload);
    json_response(['ok'=>true]);
}

json_response(['ok'=>false,'error'=>'Unknown action'], 404);
