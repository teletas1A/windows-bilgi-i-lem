<?php
/**
 * ============================================================
 *  GVN - Ajan API'si
 *  Mağaza bilgisayarlarındaki GVN ajanı bu uç nokta ile konuşur.
 * ------------------------------------------------------------
 *  ?action=enroll    -> yeni bilgisayar kaydı (ENROLL_SECRET ister)
 *  ?action=checkin   -> heartbeat + ölçümler, bekleyen komutları döndürür
 *  ?action=result    -> komut sonucunu bildirir
 *  ?action=upload    -> dosya/ekran görüntüsü yükler (multipart)
 * ============================================================
 */

require_once __DIR__ . '/../includes/helpers.php';

header('X-Content-Type-Options: nosniff');

$action = $_GET['action'] ?? '';

/** Gövdeyi JSON olarak oku */
function body_json(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}

/** agent_key ile bilgisayarı doğrular */
function auth_agent(): array
{
    $key = $_SERVER['HTTP_X_AGENT_KEY'] ?? ($_POST['agent_key'] ?? ($_GET['agent_key'] ?? ''));
    if (!$key) {
        json_out(['ok' => false, 'error' => 'agent_key yok'], 401);
    }
    $stmt = db()->prepare('SELECT * FROM computers WHERE agent_key = ?');
    $stmt->execute([$key]);
    $c = $stmt->fetch();
    if (!$c) {
        json_out(['ok' => false, 'error' => 'gecersiz agent_key'], 403);
    }
    return $c;
}

function client_ip(): string
{
    return $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '';
}

try {
    switch ($action) {

        // ---------------------------------------------------------
        // Yeni bilgisayar kaydı
        // ---------------------------------------------------------
        case 'enroll': {
            $in = body_json();
            $secret = $_SERVER['HTTP_X_ENROLL_SECRET'] ?? ($in['enroll_secret'] ?? '');
            if (!hash_equals(ENROLL_SECRET, (string)$secret)) {
                json_out(['ok' => false, 'error' => 'kayit anahtari hatali'], 403);
            }
            $hostname = mb_substr((string)($in['hostname'] ?? 'bilinmeyen'), 0, 128);
            $os       = mb_substr((string)($in['os'] ?? ''), 0, 160);
            $version  = mb_substr((string)($in['agent_version'] ?? ''), 0, 32);

            // Aynı hostname zaten varsa onu yeniden kullan (anahtarı yenile)
            $key = random_key(24);
            $stmt = db()->prepare(
                'INSERT INTO computers (agent_key, label, hostname, os, agent_version, public_ip, first_seen, last_seen)
                 VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())'
            );
            $stmt->execute([$key, $hostname, $hostname, $os, $version, client_ip()]);
            $id = (int)db()->lastInsertId();
            db()->prepare('INSERT INTO metrics (computer_id, updated_at) VALUES (?, NOW())')->execute([$id]);
            audit_log('enroll', 'Yeni bilgisayar kaydedildi: ' . $hostname, $id);
            json_out(['ok' => true, 'agent_key' => $key, 'computer_id' => $id]);
        }

        // ---------------------------------------------------------
        // Heartbeat + ölçümler; bekleyen komutları döndürür
        // ---------------------------------------------------------
        case 'checkin': {
            $c  = auth_agent();
            $in = body_json();
            $m  = $in['metrics'] ?? [];

            // Bilgisayar temel bilgilerini güncelle
            $stmt = db()->prepare(
                'UPDATE computers SET last_seen = NOW(), hostname = ?, os = ?, agent_version = ?,
                        local_ip = ?, public_ip = ?, active_user = ?
                 WHERE id = ?'
            );
            $stmt->execute([
                mb_substr((string)($in['hostname'] ?? $c['hostname']), 0, 128),
                mb_substr((string)($in['os'] ?? $c['os']), 0, 160),
                mb_substr((string)($in['agent_version'] ?? $c['agent_version']), 0, 32),
                mb_substr((string)($in['local_ip'] ?? ''), 0, 64),
                client_ip(),
                mb_substr((string)($in['current_user'] ?? ''), 0, 128),
                $c['id'],
            ]);

            // Ölçümleri güncelle
            if ($m) {
                // defender_json / processes_json yalnızca ağır turda gelir;
                // COALESCE ile hafif turlarda eski değer korunur (silinmez).
                $stmt = db()->prepare(
                    'UPDATE metrics SET cpu_percent=?, cpu_name=?, ram_total=?, ram_used=?,
                        disk_json=?, uptime=?,
                        defender_json=COALESCE(?, defender_json),
                        processes_json=COALESCE(?, processes_json),
                        updated_at=NOW()
                     WHERE computer_id=?'
                );
                $stmt->execute([
                    isset($m['cpu_percent']) ? (float)$m['cpu_percent'] : null,
                    mb_substr((string)($m['cpu_name'] ?? ''), 0, 160),
                    isset($m['ram_total']) ? (int)$m['ram_total'] : null,
                    isset($m['ram_used']) ? (int)$m['ram_used'] : null,
                    isset($m['disk']) ? json_encode($m['disk'], JSON_UNESCAPED_UNICODE) : null,
                    isset($m['uptime']) ? (int)$m['uptime'] : null,
                    isset($m['defender']) ? json_encode($m['defender'], JSON_UNESCAPED_UNICODE) : null,
                    isset($m['processes']) ? json_encode($m['processes'], JSON_UNESCAPED_UNICODE) : null,
                    $c['id'],
                ]);
            }

            // Bekleyen komutları al ve "sent" yap
            $stmt = db()->prepare("SELECT id, type, params FROM commands WHERE computer_id = ? AND status = 'pending' ORDER BY id ASC LIMIT 20");
            $stmt->execute([$c['id']]);
            $cmds = $stmt->fetchAll();
            if ($cmds) {
                $ids = array_column($cmds, 'id');
                $place = implode(',', array_fill(0, count($ids), '?'));
                db()->prepare("UPDATE commands SET status='sent' WHERE id IN ($place)")->execute($ids);
            }
            $out = array_map(function ($r) {
                return [
                    'id'     => (int)$r['id'],
                    'type'   => $r['type'],
                    'params' => $r['params'] ? json_decode($r['params'], true) : [],
                ];
            }, $cmds);

            json_out(['ok' => true, 'commands' => $out, 'poll' => 5]);
        }

        // ---------------------------------------------------------
        // Komut sonucu bildirimi
        // ---------------------------------------------------------
        case 'result': {
            $c  = auth_agent();
            $in = body_json();
            $cmdId  = (int)($in['command_id'] ?? 0);
            $status = ($in['status'] ?? 'done') === 'error' ? 'error' : 'done';
            $result = $in['result'] ?? null;
            if (!is_string($result)) $result = json_encode($result, JSON_UNESCAPED_UNICODE);
            $result = mb_substr((string)$result, 0, 6000000);

            $stmt = db()->prepare('UPDATE commands SET status=?, result=?, completed_at=NOW() WHERE id=? AND computer_id=?');
            $stmt->execute([$status, $result, $cmdId, $c['id']]);
            json_out(['ok' => true]);
        }

        // ---------------------------------------------------------
        // Dosya yükleme (ekran görüntüsü veya indirilen dosya)
        // ---------------------------------------------------------
        case 'upload': {
            $c = auth_agent();
            if (empty($_FILES['file'])) {
                json_out(['ok' => false, 'error' => 'dosya yok'], 400);
            }
            $f = $_FILES['file'];
            if ($f['error'] !== UPLOAD_ERR_OK) {
                json_out(['ok' => false, 'error' => 'yukleme hatasi: ' . $f['error']], 400);
            }
            $kind   = ($_POST['kind'] ?? 'download') === 'screenshot' ? 'screenshot' : 'download';
            $cmdId  = (int)($_POST['command_id'] ?? 0) ?: null;
            $orig   = mb_substr((string)($_POST['original_path'] ?? $f['name']), 0, 1000);

            if (!is_dir(STORAGE_DIR)) @mkdir(STORAGE_DIR, 0775, true);
            $ext = $kind === 'screenshot' ? 'png' : pathinfo($f['name'], PATHINFO_EXTENSION);
            $ext = preg_replace('/[^A-Za-z0-9]/', '', (string)$ext);
            $stored = $c['id'] . '_' . date('Ymd_His') . '_' . random_key(6) . ($ext ? '.' . $ext : '');
            $dest = STORAGE_DIR . '/' . $stored;

            if (!move_uploaded_file($f['tmp_name'], $dest)) {
                json_out(['ok' => false, 'error' => 'dosya kaydedilemedi'], 500);
            }
            $mime = $kind === 'screenshot' ? 'image/png'
                : (mime_content_type($dest) ?: 'application/octet-stream');

            $stmt = db()->prepare(
                'INSERT INTO files (computer_id, command_id, kind, original_path, stored_name, size, mime, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW())'
            );
            $stmt->execute([$c['id'], $cmdId, $kind, $orig, $stored, filesize($dest), $mime]);
            $fileId = (int)db()->lastInsertId();
            json_out(['ok' => true, 'file_id' => $fileId]);
        }

        default:
            json_out(['ok' => false, 'error' => 'bilinmeyen islem'], 400);
    }
} catch (Throwable $e) {
    error_log('GVN agent.php error: ' . $e->getMessage());
    json_out(['ok' => false, 'error' => 'sunucu hatasi'], 500);
}
