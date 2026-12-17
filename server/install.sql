-- ============================================================
--  GVN Bilgi İşlem - Veritabanı Kurulumu
--  cPanel > phpMyAdmin > (veritabanınızı seçin) > SQL sekmesi
--  Bu dosyanın tamamını yapıştırıp çalıştırın.
-- ============================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Yöneticiler (panel kullanıcıları)
CREATE TABLE IF NOT EXISTS admins (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(64)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(16)  NOT NULL DEFAULT 'admin',
  display_name  VARCHAR(128) NULL,
  last_login    DATETIME     NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bilgisayarlar (ajanlar)
CREATE TABLE IF NOT EXISTS computers (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  agent_key     VARCHAR(64)  NOT NULL UNIQUE,
  label         VARCHAR(128) NULL,              -- yöneticinin verdiği ad (örn. "Kasa 1")
  hostname      VARCHAR(128) NULL,
  os            VARCHAR(160) NULL,
  agent_version VARCHAR(32)  NULL,
  local_ip      VARCHAR(64)  NULL,
  public_ip     VARCHAR(64)  NULL,
  active_user   VARCHAR(128) NULL,
  last_seen     DATETIME     NULL,
  first_seen    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notes         TEXT         NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Son ölçümler (anlık görüntü)
CREATE TABLE IF NOT EXISTS metrics (
  computer_id    INT PRIMARY KEY,
  cpu_percent    FLOAT        NULL,
  cpu_name       VARCHAR(160) NULL,
  ram_total      BIGINT       NULL,
  ram_used       BIGINT       NULL,
  disk_json      TEXT         NULL,
  uptime         BIGINT       NULL,
  defender_json  TEXT         NULL,
  processes_json MEDIUMTEXT   NULL,
  updated_at     DATETIME     NULL,
  CONSTRAINT fk_metrics_comp FOREIGN KEY (computer_id)
      REFERENCES computers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Komut kuyruğu
CREATE TABLE IF NOT EXISTS commands (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  computer_id  INT          NOT NULL,
  type         VARCHAR(32)  NOT NULL,
  params       TEXT         NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'pending',  -- pending | sent | done | error
  result       MEDIUMTEXT   NULL,
  created_by   INT          NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME     NULL,
  KEY idx_cmd_comp (computer_id, status),
  CONSTRAINT fk_cmd_comp FOREIGN KEY (computer_id)
      REFERENCES computers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Yüklenen dosyalar (ekran görüntüsü, indirilen dosya)
CREATE TABLE IF NOT EXISTS files (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  computer_id   INT          NOT NULL,
  command_id    INT          NULL,
  kind          VARCHAR(16)  NOT NULL,            -- screenshot | download
  original_path TEXT         NULL,
  stored_name   VARCHAR(255) NOT NULL,
  size          BIGINT       NULL,
  mime          VARCHAR(128) NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_file_comp (computer_id),
  CONSTRAINT fk_file_comp FOREIGN KEY (computer_id)
      REFERENCES computers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Denetim / işlem kayıtları
CREATE TABLE IF NOT EXISTS logs (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  computer_id INT          NULL,
  admin_id    INT          NULL,
  action      VARCHAR(64)  NOT NULL,
  detail      TEXT         NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_log_comp (computer_id),
  KEY idx_log_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ------------------------------------------------------------
-- VARSAYILAN YÖNETİCİ
-- Kullanıcı adı: admin
-- Şifre        : teletas1A
-- (Giriş yaptıktan sonra panelden şifreyi değiştirmeniz önerilir.)
-- Aşağıdaki hash, password_hash('teletas1A', PASSWORD_BCRYPT) ile üretilmiştir.
-- ------------------------------------------------------------
INSERT IGNORE INTO admins (username, password_hash, role, display_name)
VALUES ('admin', '$2y$10$XmZuKJ63Ny4aSksezl2eBOmAWiiLtx8pIm4tQvftfnaEmzkzbX0DC', 'superadmin', 'Yönetici');
