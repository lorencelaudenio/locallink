<?php
declare(strict_types=1);
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/devices.php';

header('X-Content-Type-Options: nosniff');
start_session();
$action = $_GET['action'] ?? '';

if ($action === 'csrf') {
    json_response(['ok' => true, 'csrf' => ensure_csrf(), 'user' => current_user()]);
}

if ($action === 'register') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $name = clean_name((string)($in['name'] ?? ''), 100);
    $email = strtolower(trim((string)($in['email'] ?? '')));
    $password = (string)($in['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_response(['ok'=>false,'error'=>'Valid email required'], 422);
    if (strlen($password) < 8) json_response(['ok'=>false,'error'=>'Password must be at least 8 characters'], 422);
    if (find_user_by_email($email)) json_response(['ok'=>false,'error'=>'Email already registered'], 409);
    $user = create_user($name, $email, $password);
    login_user($user);
    json_response(['ok'=>true,'user'=>current_user()]);
}

if ($action === 'login') {
    require_method('POST');
    require_csrf();
    $in = json_input();
    $email = strtolower(trim((string)($in['email'] ?? '')));
    $password = (string)($in['password'] ?? '');
    $user = find_user_by_email($email);
    if (!$user || !password_verify($password, $user['password_hash'])) {
        json_response(['ok'=>false,'error'=>'Invalid email or password'], 401);
    }
    login_user($user);
    json_response(['ok'=>true,'user'=>current_user()]);
}

if ($action === 'logout') {
    require_method('POST');
    require_csrf();
    logout_user();
    json_response(['ok'=>true]);
}

if ($action === 'me') {
    json_response(['ok'=>true, 'user'=>current_user(), 'csrf'=>ensure_csrf()]);
}

json_response(['ok'=>false,'error'=>'Unknown action'], 404);
