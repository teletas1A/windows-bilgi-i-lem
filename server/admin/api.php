<?php
/**
 * Panel içi AJAX API'si (sadece giriş yapmış yöneticiler).
 * Tarayıcıdaki app.js bu uç noktayı kullanır.
 */
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/csrf.php';

$me = current_admin();
if (!$me) json_out(['ok' => false, 'error' => 'oturum yok'], 401);

$action = $_GET['action'] ?? '';
$in = json_decode(file_get_contents('php://input'), true) ?: [];

/** Durum değiştiren işlemler için CSRF + yetki */
function guard_write(string $need = 'action'): void
{
    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $t = $in['csrf'] ?? ($_SERVER['HTTP_X_CSRF'] ?? '');
    if (!$t || !hash_equals($_SESSION['csrf'] ?? '', $t)) {
        json_out(['ok' => false, 'error' => 'CSRF'], 400);
    }
    if (!can($need)) json_out(['ok' => false, 'error' => 'yetki yok'], 403);
}

try {
    switch ($action) {

        // Komut oluştur
        case 'cmd_create': {
            $type = $in['type'] ?? '';
            $allowed = ['sysinfo','processes','defender_status','defender_scan','eventlog',
                        'listdir','getfile','screenshot','shell','reboot','shutdown','lock','killproc'];
            if (!in_array($type, $allowed, true)) {
                json_out(['ok' => false, 'error' => 'gecersiz komut'], 400);
            }
            // shell yalnızca superadmin
            guard_write($type === 'shell' ? 'shell' : 'action');

            $cid = (int)($in['computer_id'] ?? 0);
            $exists = db()->prepare('SELECT id FROM computers WHERE id = ?');
            $exists->execute([$cid]);
            if (!$exists->fetch()) json_out(['ok' => false, 'error' => 'bilgisayar yok'], 404);

            $params = $in['params'] ?? [];
            $stmt = db()->prepare(
                'INSERT INTO commands (computer_id, type, params, status, created_by, created_at)
                 VALUES (?, ?, ?, "pending", ?, NOW())'
            );
            $stmt->execute([$cid, $type, json_encode($params, JSON_UNESCAPED_UNICODE), $me['id']]);
            $id = (int)db()->lastInsertId();
            audit_log('cmd:' . $type, json_encode($params, JSON_UNESCAPED_UNICODE), $cid, $me['id']);
            json_out(['ok' => true, 'command_id' => $id]);
        }

        // Komut durumu/sonucu
        case 'cmd_get': {
            $id = (int)($_GET['id'] ?? 0);
            $stmt = db()->prepare('SELECT id, type, status, result, created_at, completed_at FROM commands WHERE id = ?');
            $stmt->execute([$id]);
            $r = $stmt->fetch();
            if (!$r) json_out(['ok' => false, 'error' => 'komut yok'], 404);
            json_out(['ok' => true, 'command' => $r]);
        }

        // Anlık ölçümler
        case 'metrics': {
            $cid = (int)($_GET['computer_id'] ?? 0);
            $stmt = db()->prepare(
                'SELECT c.*, m.cpu_percent, m.cpu_name, m.ram_total, m.ram_used, m.disk_json,
                        m.uptime, m.defender_json, m.processes_json, m.updated_at
                 FROM computers c LEFT JOIN metrics m ON m.computer_id = c.id WHERE c.id = ?'
            );
            $stmt->execute([$cid]);
            $r = $stmt->fetch();
            if (!$r) json_out(['ok' => false, 'error' => 'yok'], 404);
            $r['online'] = is_online($r['last_seen']);
            json_out(['ok' => true, 'data' => $r]);
        }

        // Son yüklenen dosyalar
        case 'files_recent': {
            $cid = (int)($_GET['computer_id'] ?? 0);
            $stmt = db()->prepare('SELECT id, kind, original_path, stored_name, size, mime, created_at FROM files WHERE computer_id = ? ORDER BY id DESC LIMIT 40');
            $stmt->execute([$cid]);
            json_out(['ok' => true, 'files' => $stmt->fetchAll()]);
        }

        default:
            json_out(['ok' => false, 'error' => 'bilinmeyen islem'], 400);
    }
} catch (Throwable $e) {
    error_log('GVN admin/api.php: ' . $e->getMessage());
    json_out(['ok' => false, 'error' => 'sunucu hatasi'], 500);
}
