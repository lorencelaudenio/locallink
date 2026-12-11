<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/devices.php';
require_once __DIR__ . '/../includes/transfers.php';
require_once __DIR__ . '/../includes/signals.php';

header('X-Content-Type-Options: nosniff');
$user = require_auth();
$action = $_GET['action'] ?? '';
$userId = (int)$user['id'];

if ($action === 'create') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $senderUuid = trim((string)($in['sender_device_uuid'] ?? ''));
    $receiverUuid = trim((string)($in['receiver_device_uuid'] ?? ''));
    $files = $in['files'] ?? [];
    if (!is_array($files) || count($files) === 0) json_response(['ok'=>false,'error'=>'No files specified'], 422);
    if (count($files) > 200) json_response(['ok'=>false,'error'=>'Too many files in one request'], 422);
    $sender = db_get_device_for_user($senderUuid, $userId);
    $receiver = db_get_device_for_user($receiverUuid, $userId);
    if (!$sender) json_response(['ok'=>false,'error'=>'Sender device not registered'], 404);
    if (!$receiver) json_response(['ok'=>false,'error'=>'Receiver device not found'], 404);
    if ($sender['device_uuid'] === $receiver['device_uuid']) json_response(['ok'=>false,'error'=>'Cannot send to same device'], 422);
    // normalize files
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
    $created = db_create_transfer($userId, (int)$sender['id'], $userId, (int)$receiver['id'], $norm);
    // notify receiver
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
    require_csrf();
    $in = json_input();
    $uuid = trim((string)($in['transfer_uuid'] ?? ''));
    $decision = (string)($in['decision'] ?? ''); // accept|reject
    $t = db_get_transfer_for_user($uuid, $userId);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    if ((int)$t['receiver_user_id'] !== $userId) json_response(['ok'=>false,'error'=>'Not allowed'], 403);
    if ($t['status'] !== 'pending') json_response(['ok'=>false,'error'=>'Transfer already handled'], 409);
    if (!in_array($decision, ['accept','reject'], true)) json_response(['ok'=>false,'error'=>'Invalid decision'], 422);
    $newStatus = $decision === 'accept' ? 'accepted' : 'rejected';
    db_update_transfer_status((int)$t['id'], $newStatus, ['responded_at'=>now_utc()]);
    $fromDev = db_get_device_for_user((string)$t['receiver_uuid'], $userId); // receiver device
    $toDevId = (int)$t['sender_device_id'];
    $fromDevId = (int)$t['receiver_device_id'];
    db_enqueue_signal((int)$t['id'], $fromDevId, $toDevId, 'transfer_response', [
        'transfer_uuid'=>$uuid,
        'decision'=>$decision,
    ]);
    json_response(['ok'=>true,'status'=>$newStatus]);
}

if ($action === 'status') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $uuid = trim((string)($in['transfer_uuid'] ?? ''));
    $status = (string)($in['status'] ?? '');
    $t = db_get_transfer_for_user($uuid, $userId);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    $allowed = ['connecting','transferring','completed','failed','cancelled','expired'];
    if (!in_array($status, $allowed, true)) json_response(['ok'=>false,'error'=>'Invalid status'], 422);
    // only participants can update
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
    // notify other side
    $myDeviceUuid = trim((string)($in['device_uuid'] ?? ''));
    $from = db_get_device_for_user($myDeviceUuid, $userId);
    if ($from) {
        $toDeviceId = ((int)$from['id'] === (int)$t['sender_device_id']) ? (int)$t['receiver_device_id'] : (int)$t['sender_device_id'];
        db_enqueue_signal((int)$t['id'], (int)$from['id'], $toDeviceId, 'transfer_status', [
            'transfer_uuid'=>$uuid,
            'status'=>$status,
            'reason'=>$extra['failure_reason'] ?? null,
        ]);
    }
    json_response(['ok'=>true,'status'=>$status]);
}

if ($action === 'detail') {
    require_method('GET');
    $uuid = trim((string)($_GET['transfer_uuid'] ?? ''));
    $t = db_get_transfer_for_user($uuid, $userId);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    $files = db_transfer_files((int)$t['id']);
    json_response(['ok'=>true,'transfer'=>[
        'transfer_uuid'=>$t['transfer_uuid'],
        'status'=>$t['status'],
        'total_size'=>(int)$t['total_size'],
        'file_count'=>(int)$t['file_count'],
        'method'=>$t['method'],
        'created_at'=>$t['created_at'],
        'completed_at'=>$t['completed_at'],
        'duration_seconds'=>$t['duration_seconds'] !== null ? (int)$t['duration_seconds'] : null,
        'failure_reason'=>$t['failure_reason'],
        'sender_name'=>$t['sender_name'],
        'receiver_name'=>$t['receiver_name'],
        'sender_uuid'=>$t['sender_uuid'],
        'receiver_uuid'=>$t['receiver_uuid'],
        'files'=>$files,
        'pairing_token'=>null,
    ]]);
}

if ($action === 'list') {
    require_method('GET');
    $direction = ($_GET['direction'] ?? 'sent') === 'received' ? 'received' : 'sent';
    $page = max(1, (int)($_GET['page'] ?? 1));
    $perPage = min(50, max(5, (int)($_GET['per_page'] ?? 10)));
    $filters = [
        'status' => preg_replace('/[^a-z]/','', strtolower((string)($_GET['status'] ?? ''))),
        'q' => trim((string)($_GET['q'] ?? '')),
        'from' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($_GET['from'] ?? '')) ? $_GET['from'] : '',
        'to' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($_GET['to'] ?? '')) ? $_GET['to'] : '',
    ];
    $res = db_list_transfers($userId, $direction, $filters, $page, $perPage);
    json_response(['ok'=>true] + $res);
}

if ($action === 'recent') {
    require_method('GET');
    $stmt = db()->prepare("SELECT t.transfer_uuid, t.status, t.total_size, t.file_count, t.created_at, sd.device_name AS sender_name, rd.device_name AS receiver_name,
        (SELECT original_name FROM transfer_files f WHERE f.transfer_id=t.id ORDER BY f.id ASC LIMIT 1) AS first_file_name
        FROM transfer_requests t
        JOIN devices sd ON sd.id=t.sender_device_id
        JOIN devices rd ON rd.id=t.receiver_device_id
        WHERE t.sender_user_id=? OR t.receiver_user_id=?
        ORDER BY t.created_at DESC LIMIT 8");
    $stmt->execute([$userId,$userId]);
    json_response(['ok'=>true,'items'=>$stmt->fetchAll()]);
}

if ($action === 'stats') {
    require_method('GET');
    json_response(['ok'=>true,'stats'=>db_dashboard_stats($userId)]);
}

if ($action === 'pending') {
    require_method('GET');
    $deviceUuid = trim((string)($_GET['device_uuid'] ?? ''));
    $dev = db_get_device_for_user($deviceUuid, $userId);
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
