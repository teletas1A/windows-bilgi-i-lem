<?php
require_once __DIR__ . '/../config.php';

/**
 * Tek bir PDO bağlantısı döndürür.
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        } catch (PDOException $e) {
            http_response_code(500);
            // Ayrıntıyı loglara yaz, kullanıcıya genel mesaj göster.
            error_log('GVN DB error: ' . $e->getMessage());
            die('Veritabanına bağlanılamadı. config.php içindeki bilgileri kontrol edin.');
        }
    }
    return $pdo;
}
