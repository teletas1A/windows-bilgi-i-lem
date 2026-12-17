<?php
require_once __DIR__ . '/../includes/auth.php';
require_login();

$id = (int)($_GET['id'] ?? 0);
$inline = !empty($_GET['inline']);

$stmt = db()->prepare('SELECT * FROM files WHERE id = ?');
$stmt->execute([$id]);
$f = $stmt->fetch();
if (!$f) { http_response_code(404); die('Dosya bulunamadı.'); }

$path = STORAGE_DIR . '/' . basename($f['stored_name']);
if (!is_file($path)) { http_response_code(404); die('Dosya diskte yok.'); }

$name = basename(str_replace('\\', '/', $f['original_path'] ?: $f['stored_name']));
$name = $name ?: $f['stored_name'];

header('Content-Type: ' . ($f['mime'] ?: 'application/octet-stream'));
header('Content-Length: ' . filesize($path));
$disp = $inline ? 'inline' : 'attachment';
header('Content-Disposition: ' . $disp . '; filename="' . rawurlencode($name) . '"');
header('X-Content-Type-Options: nosniff');
readfile($path);
exit;
