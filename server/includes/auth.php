<?php
require_once __DIR__ . '/helpers.php';

/**
 * Oturum / yetki yönetimi
 *
 * Roller:
 *   superadmin : her şey (kullanıcı yönetimi, uzaktan komut/shell, silme)
 *   admin      : bilgisayarları görüntüleme + eylemler (shell hariç), dosya
 *   viewer     : sadece görüntüleme (eylem yok)
 */

function current_admin(): ?array
{
    if (empty($_SESSION['admin_id'])) return null;
    static $cache = null;
    if ($cache !== null) return $cache;
    $stmt = db()->prepare('SELECT * FROM admins WHERE id = ?');
    $stmt->execute([$_SESSION['admin_id']]);
    $a = $stmt->fetch();
    $cache = $a ?: null;
    return $cache;
}

function is_logged_in(): bool
{
    return current_admin() !== null;
}

function require_login(): array
{
    $a = current_admin();
    if (!$a) {
        header('Location: login.php');
        exit;
    }
    return $a;
}

function has_role(string ...$roles): bool
{
    $a = current_admin();
    if (!$a) return false;
    return in_array($a['role'], $roles, true);
}

/** Belirli bir eylemi yapma yetkisi var mı? */
function can(string $what): bool
{
    $a = current_admin();
    if (!$a) return false;
    $role = $a['role'];
    switch ($what) {
        case 'view':
            return in_array($role, ['superadmin', 'admin', 'viewer'], true);
        case 'action':      // komut gönderme, tarama, dosya indirme vb.
            return in_array($role, ['superadmin', 'admin'], true);
        case 'shell':       // uzaktan komut satırı (tehlikeli)
        case 'manage_users':
        case 'delete':
        case 'uninstall':
            return $role === 'superadmin';
        default:
            return false;
    }
}

function require_can(string $what): void
{
    if (!can($what)) {
        http_response_code(403);
        die('Bu işlem için yetkiniz yok.');
    }
}

/** Giriş yapar; başarılıysa true */
function attempt_login(string $username, string $password): bool
{
    $stmt = db()->prepare('SELECT * FROM admins WHERE username = ?');
    $stmt->execute([$username]);
    $a = $stmt->fetch();
    if ($a && password_verify($password, $a['password_hash'])) {
        session_regenerate_id(true);
        $_SESSION['admin_id'] = $a['id'];
        db()->prepare('UPDATE admins SET last_login = NOW() WHERE id = ?')->execute([$a['id']]);
        audit_log('login', 'Giriş yapıldı: ' . $username, null, $a['id']);
        return true;
    }
    return false;
}

function logout(): void
{
    $a = current_admin();
    if ($a) audit_log('logout', 'Çıkış yapıldı', null, $a['id']);
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
}
