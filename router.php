<?php
// Simple router hint for PHP built-in server (optional). Apache/Nginx should serve files directly.
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$file = __DIR__ . $uri;
if ($uri !== '/' && file_exists($file)) return false;
if ($uri === '/' || $uri === '/index.php') { require __DIR__ . '/index.php'; return true; }
http_response_code(404);
echo 'Not found';
