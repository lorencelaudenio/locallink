<?php
declare(strict_types=1);
require_once __DIR__ . '/includes/auth.php';
start_session();
$user = current_user();
if ($user) {
    header('Location: index.php');
    exit;
}
$csrf = ensure_csrf();
?><!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>LocalLink — Sign in</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/app.css">
</head>
<body class="auth-body">
  <div class="auth-shell">
    <div class="auth-brand">
      <div class="brand-mark" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M7 7l10 10M17 7v6a4 4 0 01-4 4H7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </div>
      <div>
        <p class="brand-name">LocalLink</p>
        <p class="brand-tag">Direct Wi-Fi file transfer. Private by design.</p>
      </div>
    </div>

    <div class="auth-card">
      <div class="auth-tabs" role="tablist">
        <button class="auth-tab active" data-tab="login" role="tab" aria-selected="true">Sign in</button>
        <button class="auth-tab" data-tab="register" role="tab" aria-selected="false">Create account</button>
      </div>

      <form id="loginForm" class="auth-form" autocomplete="on">
        <label class="field">
          <span>Email</span>
          <input type="email" name="email" required placeholder="you@example.com" autocomplete="email">
        </label>
        <label class="field">
          <span>Password</span>
          <input type="password" name="password" required placeholder="Your password" autocomplete="current-password">
        </label>
        <p class="form-error" id="loginError" role="status" aria-live="polite"></p>
        <button type="submit" class="btn btn-primary btn-full">Sign in</button>
      </form>

      <form id="registerForm" class="auth-form" hidden autocomplete="on">
        <label class="field">
          <span>Name</span>
          <input type="text" name="name" required placeholder="Your name" autocomplete="name" maxlength="100">
        </label>
        <label class="field">
          <span>Email</span>
          <input type="email" name="email" required placeholder="you@example.com" autocomplete="email">
        </label>
        <label class="field">
          <span>Password</span>
          <input type="password" name="password" required placeholder="At least 8 characters" minlength="8" autocomplete="new-password">
        </label>
        <p class="form-error" id="registerError" role="status" aria-live="polite"></p>
        <button type="submit" class="btn btn-primary btn-full">Create account</button>
      </form>

      <p class="auth-note">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="vertical-align:-2px"><path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" stroke="currentColor" stroke-width="1.5"/><path d="M9 12l2 2 4-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
        Files move directly between your devices over Wi-Fi. The server never sees your file contents.
      </p>
    </div>
    <p class="auth-footer">Open this page on another device on the same Wi-Fi to connect them.</p>
  </div>

  <script>
    window.LL = { csrf: <?php echo json_encode($csrf); ?>, user: null, page: 'auth' };
  </script>
  <script src="assets/js/app.js"></script>
</body>
</html>
