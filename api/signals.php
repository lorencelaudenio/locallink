<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/transfers.php';
require_once __DIR__ . '/../includes/signals.php';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
$action = $_GET['action'] ?? '';

if ($action === 'poll') {
    require_method('GET');
    $transferUuid = trim((string)($_GET['transfer_uuid'] ?? ''));
    $role = (string)($_GET['role'] ?? '');
    $key = trim((string)($_GET['key'] ?? ''));
    $afterId = max(0, (int)($_GET['after_id'] ?? 0));
    $t = db_get_transfer($transferUuid);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    if (!in_array($role, ['sender','receiver'], true)) json_response(['ok'=>false,'error'=>'Invalid role'], 422);
    db_assert_participant($t, $role, $key);
    $limit = (int)app_config()['app']['signal_poll_limit'];
    $signals = db_poll_signals((int)$t['id'], $role, $afterId, $limit);
    json_response(['ok'=>true,'signals'=>$signals,'server_time'=>now_utc(),'status'=>$t['status']]);
}

if ($action === 'send') {
    require_method('POST');
    $in = json_input();
    $transferUuid = trim((string)($in['transfer_uuid'] ?? ''));
    $role = (string)($in['role'] ?? '');
    $key = trim((string)($in['key'] ?? ''));
    $type = preg_replace('/[^a-z0-9_\-]/i', '', (string)($in['type'] ?? ''));
    $payload = $in['payload'] ?? null;
    if (!is_array($payload)) json_response(['ok'=>false,'error'=>'Invalid payload'], 422);
    $allowed = ['offer','answer','ice','ice_done','transfer_meta','cancel','error','ping'];
    if (!in_array($type, $allowed, true)) json_response(['ok'=>false,'error'=>'Invalid signal type'], 422);
    $t = db_get_transfer($transferUuid);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    if (!in_array($role, ['sender','receiver'], true)) json_response(['ok'=>false,'error'=>'Invalid role'], 422);
    db_assert_participant($t, $role, $key);
    $toRole = $role === 'sender' ? 'receiver' : 'sender';
    $payloadStr = json_encode($payload);
    if ($payloadStr === false || strlen($payloadStr) > 64000) json_response(['ok'=>false,'error'=>'Payload too large; file data must not go through server'], 413);
    if (isset($payload['fileData']) || isset($payload['chunk']) || isset($payload['bytes'])) {
        json_response(['ok'=>false,'error'=>'File contents are not allowed in signaling'], 422);
    }
    db_enqueue_signal((int)$t['id'], $role, $toRole, $type, $payload);
    json_response(['ok'=>true]);
}

json_response(['ok'=>false,'error'=>'Unknown action'], 404);
