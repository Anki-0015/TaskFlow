CREATE DATABASE IF NOT EXISTS taskflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE taskflow;

-- One-time setup steps that must not be repeated on every start.
CREATE TABLE IF NOT EXISTS schema_migrations (
  name       VARCHAR(191) NOT NULL PRIMARY KEY,
  applied_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(100)  NOT NULL,
  username     VARCHAR(40)   NOT NULL,
  email        VARCHAR(150)  NOT NULL,
  password     VARCHAR(255)  NOT NULL,
  session_version INT UNSIGNED NOT NULL DEFAULT 0,
  role         ENUM('admin', 'member') NOT NULL DEFAULT 'member',
  avatar       VARCHAR(255)  DEFAULT NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT uq_users_username UNIQUE (username),
  INDEX idx_users_email (email)
) ENGINE=InnoDB;


-- Sessions ended by logout before their token expires (one row per signed-out session).
CREATE TABLE IF NOT EXISTS revoked_sessions (
  jti        CHAR(36) NOT NULL PRIMARY KEY,
  expires_at DATETIME NOT NULL,
  INDEX idx_revoked_sessions_expiry (expires_at)
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS password_reset_codes (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       INT UNSIGNED NOT NULL,
  code_hash     CHAR(64) NOT NULL,
  expires_at    DATETIME NOT NULL,
  attempt_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  consumed_at   DATETIME DEFAULT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_password_reset_codes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_password_reset_codes_user_created (user_id, created_at),
  INDEX idx_password_reset_codes_expiry (expires_at)
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS projects (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(150)  NOT NULL,
  description  TEXT          DEFAULT NULL,
  start_date   DATE          DEFAULT NULL,
  end_date     DATE          DEFAULT NULL,
  status       ENUM('PLANNING', 'ACTIVE', 'COMPLETED', 'ON_HOLD') NOT NULL DEFAULT 'PLANNING',
  created_by   INT UNSIGNED  NOT NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,

  INDEX idx_projects_created_by (created_by),
  INDEX idx_projects_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS project_members (
  project_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  role ENUM('MANAGER', 'MEMBER', 'VIEWER') NOT NULL DEFAULT 'MEMBER',
  added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, user_id),
  CONSTRAINT fk_project_members_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_project_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS project_invitations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  invited_user_id INT UNSIGNED NOT NULL,
  invited_by INT UNSIGNED NOT NULL,
  role ENUM('MANAGER', 'MEMBER', 'VIEWER') NOT NULL DEFAULT 'MEMBER',
  status ENUM('PENDING', 'ACCEPTED', 'DECLINED') NOT NULL DEFAULT 'PENDING',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at DATETIME DEFAULT NULL,
  -- 1 while PENDING, NULL afterwards: allows one open invitation per user and
  -- project while keeping any number of historical responses.
  pending_flag TINYINT AS (IF(status = 'PENDING', 1, NULL)) STORED,
  CONSTRAINT uq_project_invitations_pending UNIQUE (project_id, invited_user_id, pending_flag),
  CONSTRAINT fk_project_invitations_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_project_invitations_user FOREIGN KEY (invited_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_project_invitations_inviter FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_project_invitations_inbox (invited_user_id, status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS project_messages (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  body       VARCHAR(2000) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_project_messages_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_project_messages_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_project_messages_project_id_id (project_id, id)
) ENGINE=InnoDB;



CREATE TABLE IF NOT EXISTS tasks (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id   INT UNSIGNED  NOT NULL,
  title        VARCHAR(200)  NOT NULL,
  description  TEXT          DEFAULT NULL,
  priority     ENUM('LOW', 'MEDIUM', 'HIGH') NOT NULL DEFAULT 'MEDIUM',
  status       ENUM('TODO', 'IN_PROGRESS', 'COMPLETED') NOT NULL DEFAULT 'TODO',
  due_date     DATE          DEFAULT NULL,
  completed_at DATETIME      DEFAULT NULL,
  version      INT UNSIGNED  NOT NULL DEFAULT 0,
  created_by   INT UNSIGNED  NOT NULL,
  assigned_to  INT UNSIGNED  DEFAULT NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT fk_tasks_project    FOREIGN KEY (project_id)  REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_tasks_created_by FOREIGN KEY (created_by)  REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_tasks_assigned   FOREIGN KEY (assigned_to) REFERENCES users(id)    ON DELETE SET NULL,

  INDEX idx_tasks_project_id  (project_id),
  INDEX idx_tasks_assigned_to (assigned_to),
  INDEX idx_tasks_status      (status),
  INDEX idx_tasks_priority    (priority),
  INDEX idx_tasks_completed_at (completed_at),
  INDEX idx_tasks_project_updated (project_id, updated_at)
) ENGINE=InnoDB;
