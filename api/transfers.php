<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/devices.php';
require_once __DIR__ . '/../includes/transfers.php';
require_once __DIR__ . '/../includes/signals.php';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
$action = $_GET['action'] ?? '';

if ($action === 'create') {
    require_method('POST');
    $in = json_input();
    $senderUuid = trim((string)($in['sender_device_uuid'] ?? ''));
    $receiverUuid = trim((string)($in['receiver_device_uuid'] ?? ''));
    $files = $in['files'] ?? [];
    if (!is_array($files) || count($files) === 0) json_response(['ok'=>false,'error'=>'No files specified'], 422);
    if (count($files) > 200) json_response(['ok'=>false,'error'=>'Too many files in one request'], 422);
    $sender = db_get_device_by_uuid($senderUuid);
    $receiver = db_get_device_by_uuid($receiverUuid);
    if (!$sender) json_response(['ok'=>false,'error'=>'Sender device not registered'], 404);
    if (!$receiver) json_response(['ok'=>false,'error'=>'Receiver device not found'], 404);
    if ($sender['device_uuid'] === $receiver['device_uuid']) json_response(['ok'=>false,'error'=>'Cannot send to same device'], 422);
    $norm = [];
    $total = 0;
    foreach ($files as $f) {
        if (!is_array($f)) continue;
        $name = mb_substr((string)($f['name'] ?? 'file'), 0, 255);
        $size = max(0, (int)($f['size'] ?? 0));
        $type = mb_substr((string)($f['type'] ?? ''), 0, 120);
        $path = mb_substr((string)($f['path'] ?? $name), 0, 500);
        $norm[] = ['name'=>$name,'size'=>$size,'type'=>$type,'path'=>$path];
        $total += $size;
    }
    if (!$norm) json_response(['ok'=>false,'error'=>'No valid files'], 422);
    $created = db_create_transfer((int)$sender['id'], (int)$receiver['id'], $norm);
    db_enqueue_signal($created['id'], (int)$sender['id'], (int)$receiver['id'], 'transfer_request', [
        'transfer_uuid' => $created['transfer_uuid'],
        'from' => ['device_uuid'=>$sender['device_uuid'],'name'=>$sender['device_name'],'type'=>$sender['device_type'],'browser'=>$sender['browser']],
        'files' => $norm,
        'total_size' => $total,
        'file_count' => count($norm),
        'pairing_token' => $created['pairing_token'],
    ]);
    json_response(['ok'=>true,'transfer'=>[
        'transfer_uuid'=>$created['transfer_uuid'],
        'status'=>'pending',
        'pairing_token'=>$created['pairing_token'],
        'total_size'=>$total,
        'file_count'=>count($norm),
    ]]);
}

if ($action === 'respond') {
    require_method('POST');
    $in = json_input();
    $uuid = trim((string)($in['transfer_uuid'] ?? ''));
    $decision = (string)($in['decision'] ?? ''); // accept|reject
    $deviceUuid = trim((string)($in['device_uuid'] ?? ''));
    $t = db_get_transfer($uuid);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    $dev = db_get_device_by_uuid($deviceUuid);
    if (!$dev || (int)$dev['id'] !== (int)$t['receiver_device_id']) json_response(['ok'=>false,'error'=>'Not allowed'], 403);
    if ($t['status'] !== 'pending') json_response(['ok'=>false,'error'=>'Transfer already handled'], 409);
    if (!in_array($decision, ['accept','reject'], true)) json_response(['ok'=>false,'error'=>'Invalid decision'], 422);
    $newStatus = $decision === 'accept' ? 'accepted' : 'rejected';
    db_update_transfer_status((int)$t['id'], $newStatus, ['responded_at'=>now_utc()]);
    db_enqueue_signal((int)$t['id'], (int)$t['receiver_device_id'], (int)$t['sender_device_id'], 'transfer_response', [
        'transfer_uuid'=>$uuid,
        'decision'=>$decision,
    ]);
    json_response(['ok'=>true,'status'=>$newStatus]);
}

if ($action === 'status') {
    require_method('POST');
    $in = json_input();
    $uuid = trim((string)($in['transfer_uuid'] ?? ''));
    $status = (string)($in['status'] ?? '');
    $deviceUuid = trim((string)($in['device_uuid'] ?? ''));
    $t = db_get_transfer($uuid);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    $dev = db_get_device_by_uuid($deviceUuid);
    if (!$dev) json_response(['ok'=>false,'error'=>'Unknown device'], 404);
    $allowed = ['connecting','transferring','completed','failed','cancelled','expired'];
    if (!in_array($status, $allowed, true)) json_response(['ok'=>false,'error'=>'Invalid status'], 422);
    $extra = [];
    if ($status === 'connecting' || $status === 'transferring') {
        if (empty($t['started_at'])) $extra['started_at'] = now_utc();
    }
    if ($status === 'completed') {
        $extra['completed_at'] = now_utc();
        $start = $t['started_at'] ? strtotime($t['started_at'] . ' UTC') : strtotime($t['created_at'] . ' UTC');
        $extra['duration_seconds'] = max(0, time() - ($start ?: time()));
    }
    if ($status === 'failed' || $status === 'cancelled') {
        $extra['failure_reason'] = mb_substr((string)($in['reason'] ?? ''), 0, 255);
        $extra['completed_at'] = now_utc();
        $start = $t['started_at'] ? strtotime($t['started_at'] . ' UTC') : strtotime($t['created_at'] . ' UTC');
        $extra['duration_seconds'] = max(0, time() - ($start ?: time()));
    }
    db_update_transfer_status((int)$t['id'], $status, $extra);
    $from = $dev;
    $toDeviceId = ((int)$from['id'] === (int)$t['sender_device_id']) ? (int)$t['receiver_device_id'] : (((int)$from['id'] === (int)$t['receiver_device_id']) ? (int)$t['sender_device_id'] : 0);
    if ($toDeviceId !== 0) {
        db_enqueue_signal((int)$t['id'], (int)$from['id'], $toDeviceId, 'transfer_status', [
            'transfer_uuid'=>$uuid,
            'status'=>$status,
            'reason'=>$extra['failure_reason'] ?? null,
        ]);
    }
    json_response(['ok'=>true,'status'=>$status]);
}

if ($action === 'pending') {
    require_method('GET');
    $deviceUuid = trim((string)($_GET['device_uuid'] ?? ''));
    $dev = db_get_device_by_uuid($deviceUuid);
    if (!$dev) json_response(['ok'=>false,'error'=>'Unknown device'], 404);
    $stmt = db()->prepare("SELECT t.id, t.transfer_uuid, t.status, t.total_size, t.file_count, t.created_at, sd.device_name AS sender_name, sd.device_uuid AS sender_uuid, sd.device_type AS sender_type, sd.browser AS sender_browser
        FROM transfer_requests t JOIN devices sd ON sd.id=t.sender_device_id
        WHERE t.receiver_device_id=? AND t.status IN ('pending','accepted','connecting','transferring')
        ORDER BY t.created_at DESC LIMIT 20");
    $stmt->execute([(int)$dev['id']]);
    $items = [];
    foreach ($stmt->fetchAll() as $row) {
        $row['files'] = db_transfer_files((int)$row['id']);
        unset($row['id']);
        $items[] = $row;
    }
    json_response(['ok'=>true,'items'=>$items]);
}

json_response(['ok'=>false,'error'=>'Unknown action'], 404);
