<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/transfers.php';
require_once __DIR__ . '/../includes/signals.php';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
$action = $_GET['action'] ?? '';

if ($action === 'create') {
    require_method('POST');
    $in = json_input();
    $senderName = clean_name((string)($in['sender_name'] ?? 'Sender'));
    $files = $in['files'] ?? [];
    if (!is_array($files) || count($files) === 0) json_response(['ok'=>false,'error'=>'No files specified'], 422);
    if (count($files) > 200) json_response(['ok'=>false,'error'=>'Too many files in one request'], 422);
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
    $created = db_create_transfer($senderName, $norm);
    json_response(['ok'=>true,'transfer'=>[
        'transfer_uuid'=>$created['transfer_uuid'],
        'code'=>$created['code'],
        'sender_key'=>$created['sender_key'],
        'status'=>'pending',
        'total_size'=>$total,
        'file_count'=>count($norm),
        'expires_in'=>900,
    ]]);
}

if ($action === 'lookup') {
    require_method('POST');
    $in = json_input();
    $code = strtoupper(trim((string)($in['code'] ?? '')));
    $t = db_get_transfer_by_code($code);
    if (!$t) json_response(['ok'=>false,'error'=>'Code not found or expired'], 404);
    if ($t['status'] !== 'pending') json_response(['ok'=>false,'error'=>'Transfer already handled'], 409);
    $files = db_transfer_files((int)$t['id']);
    json_response(['ok'=>true,'transfer'=>[
        'transfer_uuid'=>$t['transfer_uuid'],
        'code'=>$t['code'],
        'sender_name'=>$t['sender_name'],
        'status'=>$t['status'],
        'total_size'=>(int)$t['total_size'],
        'file_count'=>(int)$t['file_count'],
        'files'=>array_map(fn($f)=>['name'=>$f['original_name'],'size'=>(int)$f['file_size'],'type'=>$f['file_type'],'path'=>$f['relative_path']], $files),
        'expires_at'=>$t['expires_at'],
    ]]);
}

if ($action === 'respond') {
    require_method('POST');
    $in = json_input();
    $uuid = trim((string)($in['transfer_uuid'] ?? ''));
    $decision = (string)($in['decision'] ?? ''); // accept|reject
    $receiverName = clean_name((string)($in['receiver_name'] ?? 'Receiver'));
    $receiverKey = trim((string)($in['receiver_key'] ?? ''));
    $t = db_get_transfer($uuid);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    if ($t['status'] !== 'pending') json_response(['ok'=>false,'error'=>'Transfer already handled'], 409);
    if (!in_array($decision, ['accept','reject'], true)) json_response(['ok'=>false,'error'=>'Invalid decision'], 422);

    if ($decision === 'accept') {
        if (!preg_match('/^[a-f0-9]{32}$/i', $receiverKey)) $receiverKey = bin2hex(random_bytes(16));
        $newStatus = 'accepted';
        db_update_transfer_status((int)$t['id'], $newStatus, ['responded_at'=>now_utc(), 'receiver_key'=>$receiverKey, 'receiver_name'=>$receiverName]);
        db_enqueue_signal((int)$t['id'], 'receiver', 'sender', 'transfer_response', [
            'transfer_uuid'=>$uuid,
            'decision'=>$decision,
            'receiver_name'=>$receiverName,
        ]);
        json_response(['ok'=>true,'status'=>$newStatus,'transfer_uuid'=>$uuid,'receiver_key'=>$receiverKey]);
    }

    db_update_transfer_status((int)$t['id'], 'rejected', ['responded_at'=>now_utc(), 'receiver_name'=>$receiverName]);
    db_enqueue_signal((int)$t['id'], 'receiver', 'sender', 'transfer_response', [
        'transfer_uuid'=>$uuid,
        'decision'=>'reject',
        'receiver_name'=>$receiverName,
    ]);
    json_response(['ok'=>true,'status'=>'rejected']);
}

if ($action === 'status') {
    require_method('POST');
    $in = json_input();
    $uuid = trim((string)($in['transfer_uuid'] ?? ''));
    $status = (string)($in['status'] ?? '');
    $role = (string)($in['role'] ?? '');
    $key = trim((string)($in['key'] ?? ''));
    $t = db_get_transfer($uuid);
    if (!$t) json_response(['ok'=>false,'error'=>'Transfer not found'], 404);
    if (!in_array($role, ['sender','receiver'], true)) json_response(['ok'=>false,'error'=>'Invalid role'], 422);
    db_assert_participant($t, $role, $key);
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
    $toRole = $role === 'sender' ? 'receiver' : 'sender';
    if (!empty($t['receiver_key']) || $status === 'cancelled' || $status === 'failed') {
        db_enqueue_signal((int)$t['id'], $role, $toRole, 'transfer_status', [
            'transfer_uuid'=>$uuid,
            'status'=>$status,
            'reason'=>$extra['failure_reason'] ?? null,
        ]);
    }
    json_response(['ok'=>true,'status'=>$status]);
}

json_response(['ok'=>false,'error'=>'Unknown action'], 404);
