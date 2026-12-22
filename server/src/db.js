import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const DATABASE_FILENAME = "tingji.sqlite";

export function openDatabase(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, DATABASE_FILENAME));
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      username_lower TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS configs (
      user_id TEXT PRIMARY KEY,
      revision INTEGER NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  const insertUserStmt = db.prepare(`
    INSERT INTO users (id, username, username_lower, password_hash, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const selectUserByLower = db.prepare(`
    SELECT id, username, password_hash, created_at
    FROM users
    WHERE username_lower = ?
  `);
  const selectUserById = db.prepare(`
    SELECT id, username, created_at
    FROM users
    WHERE id = ?
  `);
  const selectConfig = db.prepare(`
    SELECT revision, payload, updated_at
    FROM configs
    WHERE user_id = ?
  `);
  const insertConfig = db.prepare(`
    INSERT INTO configs (user_id, revision, payload, updated_at)
    VALUES (?, ?, ?, ?)
  `);
  const updateConfig = db.prepare(`
    UPDATE configs
    SET revision = ?, payload = ?, updated_at = ?
    WHERE user_id = ?
  `);

  let closed = false;

  function insertUser(user) {
    try {
      insertUserStmt.run(
        user.id,
        user.username,
        user.username.toLowerCase(),
        user.passwordHash,
        user.createdAt,
      );
      return { ok: true };
    } catch (err) {
      if (isUniqueConstraint(err)) return { ok: false };
      throw err;
    }
  }

  function findUserByName(usernameLower) {
    const row = selectUserByLower.get(usernameLower);
    if (!row) return null;
    return {
      id: row.id,
      username: row.username,
      createdAt: row.created_at,
      passwordHash: row.password_hash,
    };
  }

  function findUserById(id) {
    const row = selectUserById.get(id);
    if (!row) return null;
    return {
      id: row.id,
      username: row.username,
      createdAt: row.created_at,
    };
  }

  function readConfig(userId) {
    return configFromRow(selectConfig.get(userId));
  }

  // 没有记录时客户端 revision 必须是 0，写入后变成 1；与当前值相等则加 1；否则冲突。
  function saveConfig(userId, revision, payload) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const current = selectConfig.get(userId);
      if (!current) {
        if (revision !== 0) {
          db.exec("ROLLBACK");
          return { conflict: emptyConfig() };
        }
        const updatedAt = new Date().toISOString();
        insertConfig.run(userId, 1, payload, updatedAt);
        db.exec("COMMIT");
        return { config: { revision: 1, payload, updatedAt } };
      }
      const currentRevision = Number(current.revision);
      if (currentRevision !== revision) {
        db.exec("ROLLBACK");
        return {
          conflict: {
            revision: currentRevision,
            payload: current.payload,
            updatedAt: current.updated_at,
          },
        };
      }
      const nextRevision = currentRevision + 1;
      const updatedAt = new Date().toISOString();
      updateConfig.run(nextRevision, payload, updatedAt, userId);
      db.exec("COMMIT");
      return { config: { revision: nextRevision, payload, updatedAt } };
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // 事务可能已经结束。
      }
      throw err;
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    db.close();
  }

  return {
    insertUser,
    findUserByName,
    findUserById,
    readConfig,
    saveConfig,
    close,
  };
}

function configFromRow(row) {
  if (!row) return emptyConfig();
  return {
    revision: Number(row.revision),
    payload: row.payload,
    updatedAt: row.updated_at,
  };
}

function emptyConfig() {
  return { revision: 0, payload: null, updatedAt: null };
}

function isUniqueConstraint(err) {
  return Boolean(err) && (err.errcode === 2067 || /UNIQUE constraint failed/.test(String(err.message)));
}
