require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const LOCAL_ADMIN_PASSWORD = 'TaskFlow-Local-Admin-2026!';

function getAdminBootstrapConfig() {
  const values = {
    name: process.env.ADMIN_NAME || '',
    email: process.env.ADMIN_EMAIL || '',
    username: process.env.ADMIN_USERNAME || '',
    password: process.env.ADMIN_PASSWORD || '',
  };
  const configured = Object.values(values).filter((value) => value.trim() !== '').length;

  if (configured === 0) return null;
  if (configured !== Object.keys(values).length) {
    throw new Error('Set ADMIN_NAME, ADMIN_EMAIL, ADMIN_USERNAME and ADMIN_PASSWORD together.');
  }

  const config = {
    name: values.name.trim(),
    email: values.email.trim().toLowerCase(),
    username: values.username.trim().toLowerCase(),
    // Passwords are intentionally not trimmed; whitespace may be part of the credential.
    password: values.password,
  };
  const emailIsValid = config.email.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.email);
  const passwordBytes = Buffer.byteLength(config.password, 'utf8');

  if (!config.name || config.name.length > 100) {
    throw new Error('ADMIN_NAME must be between 1 and 100 characters.');
  }
  if (!emailIsValid || /@example\.(com|net|org)$/i.test(config.email)) {
    throw new Error('Set ADMIN_EMAIL to a real, valid email address.');
  }
  if (!/^[a-z0-9_]{3,40}$/.test(config.username)) {
    throw new Error('ADMIN_USERNAME must be 3–40 characters using lowercase letters, numbers or underscores.');
  }
  if (passwordBytes < 16 || passwordBytes > 72 || /^(replace|change|your)[-_ ]/i.test(config.password)) {
    throw new Error('ADMIN_PASSWORD must be a unique secret between 16 and 72 UTF-8 bytes.');
  }
  if (process.env.NODE_ENV === 'production' && (
    config.password === LOCAL_ADMIN_PASSWORD || config.email.endsWith('@taskflow.local')
  )) {
    throw new Error('Replace the local development admin credentials with a real email and unique password before production setup.');
  }

  return config;
}

async function hasMigration(connection, name) {
  const [rows] = await connection.query('SELECT 1 FROM schema_migrations WHERE name = ?', [name]);
  return rows.length > 0;
}

async function recordMigration(connection, name) {
  await connection.query('INSERT IGNORE INTO schema_migrations (name) VALUES (?)', [name]);
}

// Creates (or promotes) the configured administrator exactly once. Later role
// changes made in the admin console are preserved across restarts.
async function ensureAdminAccount(connection, config) {
  const marker = `bootstrap-admin:${config.email}`;
  if (await hasMigration(connection, marker)) {
    console.log('Administrator bootstrap already applied; leaving the account unchanged.');
    return;
  }

  const [accounts] = await connection.query(
    'SELECT id, email, username, role FROM users WHERE email = ? OR username = ?',
    [config.email, config.username]
  );

  if (accounts.length > 1 || (accounts.length === 1 && (
    accounts[0].email.toLowerCase() !== config.email || accounts[0].username.toLowerCase() !== config.username
  ))) {
    throw new Error('ADMIN_EMAIL and ADMIN_USERNAME must identify the same existing account, or both be unused.');
  }

  let account = accounts[0];
  if (!account) {
    const passwordHash = await bcrypt.hash(config.password, 12);
    try {
      const [result] = await connection.query(
        'INSERT INTO users (name, username, email, password, role) VALUES (?, ?, ?, ?, \'admin\')',
        [config.name, config.username, config.email, passwordHash]
      );
      account = { id: result.insertId, role: 'admin' };
    } catch (error) {
      // Another backend may have bootstrapped the same account at the same time.
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      const [concurrentAccounts] = await connection.query(
        'SELECT id, email, username, role FROM users WHERE email = ? OR username = ?',
        [config.email, config.username]
      );
      if (concurrentAccounts.length !== 1 ||
          concurrentAccounts[0].email.toLowerCase() !== config.email ||
          concurrentAccounts[0].username.toLowerCase() !== config.username) {
        throw new Error('ADMIN_EMAIL or ADMIN_USERNAME conflicts with an existing account.');
      }
      account = concurrentAccounts[0];
    }
  }

  if (account.role !== 'admin') {
    await connection.query(
      'UPDATE users SET role = \'admin\', session_version = session_version + 1 WHERE id = ?',
      [account.id]
    );
    console.log('Configured account promoted to administrator; existing sessions were revoked.');
  } else {
    console.log('Administrator account is ready.');
  }
  await recordMigration(connection, marker);
}

// A fresh local MySQL has no TaskFlow database yet; create it when the
// configured user is allowed to. Docker provisions it separately.
async function ensureDatabaseExists(connectionOptions, databaseName) {
  const server = await mysql.createConnection(connectionOptions);
  try {
    const [rows] = await server.query('SELECT 1 FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [databaseName]);
    if (rows.length === 0) {
      await server.query(
        `CREATE DATABASE ${mysql.escapeId(databaseName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      console.log(`Created database ${databaseName}.`);
    }
  } catch (error) {
    if (error.code === 'ER_DBACCESS_DENIED_ERROR' || error.code === 'ER_SPECIFIC_ACCESS_DENIED_ERROR') {
      throw new Error(`Database ${databaseName} does not exist and ${connectionOptions.user} may not create it. Create it first, then rerun setup.`);
    }
    throw error;
  } finally {
    await server.end();
  }
}

async function setupDatabase() {
  const adminConfig = getAdminBootstrapConfig();
  const databaseName = process.env.DB_NAME || 'taskflow';
  const connectionOptions = {
    host: process.env.DB_HOST || 'localhost',
    port: Number.parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  };
  await ensureDatabaseExists(connectionOptions, databaseName);
  const connection = await mysql.createConnection({
    ...connectionOptions,
    database: databaseName,
    multipleStatements: true,
  });

  try {
    // Match the API's UTC session so timestamps written here are UTC too.
    await connection.query("SET time_zone = '+00:00'");
    const localSchemaPath = path.resolve(__dirname, '../../database/schema.sql');
    const containerSchemaPath = path.resolve(__dirname, '../database/schema.sql');
    const schemaPath = fs.existsSync(localSchemaPath) ? localSchemaPath : containerSchemaPath;
    const schema = fs.readFileSync(schemaPath, 'utf8')
      .replace(/CREATE DATABASE IF NOT EXISTS taskflow[^;]*;\s*/i, '')
      .replace(/USE taskflow;\s*/i, '');
    await connection.query(schema);
    const [usernameColumn] = await connection.query(
      `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'username'`,
      [databaseName]
    );
    if (usernameColumn.length === 0) {
      await connection.query('ALTER TABLE users ADD COLUMN username VARCHAR(40) NULL AFTER name');
      await connection.query("UPDATE users SET username = CONCAT(LEFT(REGEXP_REPLACE(SUBSTRING_INDEX(email, '@', 1), '[^a-zA-Z0-9_]', ''), 30), id) WHERE username IS NULL");
      await connection.query('ALTER TABLE users MODIFY username VARCHAR(40) NOT NULL, ADD UNIQUE INDEX uq_users_username (username)');
      console.log('Added unique usernames to existing user accounts.');
    }
    const [sessionVersionColumn] = await connection.query(
      `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'session_version'`,
      [databaseName]
    );
    if (sessionVersionColumn.length === 0) {
      await connection.query('ALTER TABLE users ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0 AFTER password');
      console.log('Added session versioning for password-change sign-outs.');
    }
    const [completedAtColumn] = await connection.query(
      `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'tasks' AND COLUMN_NAME = 'completed_at'`,
      [databaseName]
    );
    if (completedAtColumn.length === 0) {
      await connection.query('ALTER TABLE tasks ADD COLUMN completed_at DATETIME NULL DEFAULT NULL AFTER due_date, ADD INDEX idx_tasks_completed_at (completed_at)');
      await connection.query("UPDATE tasks SET completed_at = updated_at WHERE status = 'COMPLETED'");
      console.log('Added task completion timestamps for dashboard trends.');
    }
    const [projectUpdatedIndex] = await connection.query(
      `SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'tasks' AND INDEX_NAME = 'idx_tasks_project_updated'`,
      [databaseName]
    );
    if (projectUpdatedIndex.length === 0) {
      await connection.query('ALTER TABLE tasks ADD INDEX idx_tasks_project_updated (project_id, updated_at)');
    }
    const [taskVersionColumn] = await connection.query(
      `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'tasks' AND COLUMN_NAME = 'version'`,
      [databaseName]
    );
    if (taskVersionColumn.length === 0) {
      await connection.query('ALTER TABLE tasks ADD COLUMN version INT UNSIGNED NOT NULL DEFAULT 0 AFTER completed_at');
      console.log('Added task revision numbers for conflict detection.');
    }
    const [pendingInviteIndex] = await connection.query(
      `SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'project_invitations' AND INDEX_NAME = 'uq_project_invitations_pending'`,
      [databaseName]
    );
    if (pendingInviteIndex.length === 0) {
      // Keep the oldest open invitation of any duplicate pair; later copies become declined history.
      await connection.query(`
        UPDATE project_invitations dup
        JOIN project_invitations keep
          ON keep.project_id = dup.project_id
         AND keep.invited_user_id = dup.invited_user_id
         AND keep.status = 'PENDING'
         AND keep.id < dup.id
        SET dup.status = 'DECLINED', dup.responded_at = UTC_TIMESTAMP()
        WHERE dup.status = 'PENDING'`);
      const [pendingFlagColumn] = await connection.query(
        `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'project_invitations' AND COLUMN_NAME = 'pending_flag'`,
        [databaseName]
      );
      if (pendingFlagColumn.length === 0) {
        await connection.query("ALTER TABLE project_invitations ADD COLUMN pending_flag TINYINT AS (IF(status = 'PENDING', 1, NULL)) STORED");
      }
      await connection.query('ALTER TABLE project_invitations ADD CONSTRAINT uq_project_invitations_pending UNIQUE (project_id, invited_user_id, pending_flag)');
      console.log('Enforced one pending invitation per user and project.');
    }
    if (!(await hasMigration(connection, 'clear-orphaned-task-assignees'))) {
      // Earlier versions kept assignments after a member was removed from a project.
      const [cleared] = await connection.query(`
        UPDATE tasks t
        JOIN projects p ON p.id = t.project_id
        SET t.assigned_to = NULL
        WHERE t.assigned_to IS NOT NULL
          AND t.assigned_to <> p.created_by
          AND NOT EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = t.project_id AND pm.user_id = t.assigned_to)`);
      await recordMigration(connection, 'clear-orphaned-task-assignees');
      if (cleared.affectedRows > 0) console.log(`Unassigned ${cleared.affectedRows} task(s) whose assignee had left the project.`);
    }
    if (!(await hasMigration(connection, 'unassign-viewer-tasks'))) {
      // Viewers cannot change task status, so they can no longer be assignees.
      const [cleared] = await connection.query(`
        UPDATE tasks t
        JOIN projects p ON p.id = t.project_id
        JOIN project_members pm ON pm.project_id = t.project_id AND pm.user_id = t.assigned_to
        SET t.assigned_to = NULL
        WHERE pm.role = 'VIEWER' AND t.assigned_to <> p.created_by`);
      await recordMigration(connection, 'unassign-viewer-tasks');
      if (cleared.affectedRows > 0) console.log(`Unassigned ${cleared.affectedRows} task(s) assigned to viewers.`);
    }
    if (!(await hasMigration(connection, 'demote-legacy-demo-admins'))) {
      const [demotedSeedAdmins] = await connection.query(
        "UPDATE users SET role = 'member', session_version = session_version + 1 WHERE email IN ('alice@taskflow.dev', 'bob@taskflow.dev') AND role = 'admin'"
      );
      await recordMigration(connection, 'demote-legacy-demo-admins');
      if (demotedSeedAdmins.affectedRows > 0) {
        console.log('Demoted legacy demo accounts from administrator and revoked their existing sessions.');
      }
    }
    if (adminConfig) {
      await ensureAdminAccount(connection, adminConfig);
      console.log('The configured admin password is only used when the account is first created.');
    } else {
      console.log('Admin bootstrap skipped; no ADMIN_* credentials are configured.');
    }
    const [tables] = await connection.query('SHOW TABLES');
    console.log(`TaskFlow schema ready. Tables: ${tables.map((row) => Object.values(row)[0]).join(', ')}`);
  } finally {
    await connection.end();
  }
}

setupDatabase().catch((error) => {
  console.error(`Database setup failed (${error.code || 'error'}): ${error.message}`);
  process.exitCode = 1;
});
