<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

function find_user_by_email(string $email): ?array {
    $stmt = db()->prepare('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([strtolower(trim($email))]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function create_user(string $name, string $email, string $password): array {
    $name = clean_name($name, 100);
    $email = strtolower(trim($email));
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = db()->prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)');
    $stmt->execute([$name, $email, $hash, now_utc()]);
    $id = (int)db()->lastInsertId();
    return ['id' => $id, 'name' => $name, 'email' => $email];
}

function login_user(array $user): void {
    start_session();
    session_regenerate_id(true);
    $_SESSION['user'] = ['id' => (int)$user['id'], 'name' => $user['name'], 'email' => $user['email']];
}

function logout_user(): void {
    start_session();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'] ?? '', (bool)$p['secure'], (bool)$p['httponly']);
    }
    session_destroy();
}
