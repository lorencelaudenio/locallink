<?php
declare(strict_types=1);

$cfg = [
    'db' => [
        'host' => getenv('DB_HOST') ?: '127.0.0.1',
        'port' => (int)(getenv('DB_PORT') ?: 3306),
        'name' => getenv('DB_NAME') ?: 'locallink',
        'user' => getenv('DB_USER') ?: 'root',
        'pass' => getenv('DB_PASS') ?: '',
        'charset' => 'utf8mb4',
    ],
    'app' => [
        'name' => 'LocalLink',
        'base_url' => getenv('APP_BASE_URL') ?: '',
        'session_name' => 'locallink_sid',
        'secure_cookies' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'device_stale_seconds' => 25,
        'signal_poll_limit' => 50,
    ],
];

$local = __DIR__ . '/config.local.php';
if (is_file($local)) {
    $override = require $local;
    if (is_array($override)) {
        foreach ($override as $k => $v) {
            $cfg[$k] = (isset($cfg[$k]) && is_array($cfg[$k]) && is_array($v)) ? array_merge($cfg[$k], $v) : $v;
        }
    }
}

return $cfg;
