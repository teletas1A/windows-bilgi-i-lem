<?php
require_once __DIR__ . '/db.php';

/** HTML kaçışı */
function h($s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

/** JSON cevabı döndürür ve çıkar */
function json_out($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Güvenli rastgele anahtar */
function random_key(int $bytes = 24): string
{
    return bin2hex(random_bytes($bytes));
}

/** Bayt değerini okunur biçime çevirir */
function human_bytes($bytes): string
{
    $bytes = (float)$bytes;
    $units = ['B', 'KB', 'MB', 'GB', 'TB'];
    $i = 0;
    while ($bytes >= 1024 && $i < count($units) - 1) {
        $bytes /= 1024;
        $i++;
    }
    return round($bytes, 1) . ' ' . $units[$i];
}

/** Saniyeyi "3g 4s 5d" biçimine çevirir */
function human_uptime($seconds): string
{
    $seconds = (int)$seconds;
    if ($seconds <= 0) return '-';
    $d = intdiv($seconds, 86400);
    $h = intdiv($seconds % 86400, 3600);
    $m = intdiv($seconds % 3600, 60);
    $parts = [];
    if ($d) $parts[] = $d . 'g';
    if ($h) $parts[] = $h . 's';
    if ($m) $parts[] = $m . 'd';
    if (!$parts) $parts[] = $seconds . 'sn';
    return implode(' ', $parts);
}

/** "x saniye önce" biçimi */
function time_ago($datetime): string
{
    if (!$datetime) return 'hiç';
    $ts = strtotime($datetime);
    $diff = time() - $ts;
    if ($diff < 0) $diff = 0;
    if ($diff < 60) return $diff . ' sn önce';
    if ($diff < 3600) return intdiv($diff, 60) . ' dk önce';
    if ($diff < 86400) return intdiv($diff, 3600) . ' saat önce';
    return intdiv($diff, 86400) . ' gün önce';
}

/** Bir bilgisayarın çevrimiçi olup olmadığı */
function is_online($last_seen): bool
{
    if (!$last_seen) return false;
    return (time() - strtotime($last_seen)) <= OFFLINE_AFTER;
}

/** Denetim kaydı ekler */
function audit_log($action, $detail = '', $computer_id = null, $admin_id = null): void
{
    try {
        $stmt = db()->prepare(
            'INSERT INTO logs (computer_id, admin_id, action, detail, created_at)
             VALUES (?, ?, ?, ?, NOW())'
        );
        $stmt->execute([$computer_id, $admin_id, $action, mb_substr((string)$detail, 0, 2000)]);
    } catch (Throwable $e) {
        error_log('GVN audit_log error: ' . $e->getMessage());
    }
}
