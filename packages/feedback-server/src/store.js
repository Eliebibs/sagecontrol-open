import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const STATUSES = ['new', 'acknowledged', 'done'];

function decodeScreenshot(input) {
    if (!input || typeof input !== 'string') return null;
    const comma = input.indexOf(',');
    const b64 = input.startsWith('data:') && comma !== -1 ? input.slice(comma + 1) : input;
    const buf = Buffer.from(b64, 'base64');
    return buf.length > 0 ? buf : null;
}

function newId() {
    return `fb_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

export class FeedbackStore {
    constructor(dataDir) {
        this.dataDir = dataDir;
        this.screenshotsDir = path.join(dataDir, 'screenshots');
        fs.mkdirSync(this.screenshotsDir, { recursive: true });
        this.db = new Database(path.join(dataDir, 'feedback.db'));
        this.db.pragma('journal_mode = WAL');
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS feedback (
                id              TEXT PRIMARY KEY,
                created_at      INTEGER NOT NULL,
                notes           TEXT NOT NULL DEFAULT '',
                screenshot_file TEXT,
                state_json      TEXT NOT NULL DEFAULT '{}',
                status          TEXT NOT NULL DEFAULT 'new'
            );
            CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON feedback (created_at DESC);
        `);
    }

    create({ notes = '', screenshot = null, state = {}, createdAt } = {}) {
        const id = newId();
        const created = Number.isFinite(createdAt) ? createdAt : Date.now();
        const png = decodeScreenshot(screenshot);
        let screenshotFile = null;
        if (png) {
            screenshotFile = `${id}.png`;
            fs.writeFileSync(path.join(this.screenshotsDir, screenshotFile), png);
        }
        const stateJson = JSON.stringify(state ?? {});
        this.db
            .prepare(
                `INSERT INTO feedback (id, created_at, notes, screenshot_file, state_json, status)
                 VALUES (?, ?, ?, ?, ?, 'new')`,
            )
            .run(id, created, String(notes ?? ''), screenshotFile, stateJson);
        return this.get(id, { includeScreenshot: false });
    }

    list({ limit = 100, since = null } = {}) {
        const lim = Math.max(1, Math.min(1000, Number(limit) || 100));
        const rows = since
            ? this.db
                  .prepare(
                      `SELECT * FROM feedback WHERE created_at > ? ORDER BY created_at DESC LIMIT ?`,
                  )
                  .all(Number(since), lim)
            : this.db
                  .prepare(`SELECT * FROM feedback ORDER BY created_at DESC LIMIT ?`)
                  .all(lim);
        return rows.map((r) => this._rowToSummary(r));
    }

    get(id, { includeScreenshot = true } = {}) {
        const row = this.db.prepare(`SELECT * FROM feedback WHERE id = ?`).get(id);
        if (!row) return null;
        const summary = this._rowToSummary(row);
        if (!includeScreenshot) return summary;
        let screenshot = null;
        if (row.screenshot_file) {
            const p = path.join(this.screenshotsDir, row.screenshot_file);
            if (fs.existsSync(p)) {
                screenshot = `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
            }
        }
        return { ...summary, screenshot };
    }

    screenshotPath(id) {
        const row = this.db.prepare(`SELECT screenshot_file FROM feedback WHERE id = ?`).get(id);
        if (!row || !row.screenshot_file) return null;
        const p = path.join(this.screenshotsDir, row.screenshot_file);
        return fs.existsSync(p) ? p : null;
    }

    setStatus(id, status) {
        if (!STATUSES.includes(status)) return { error: 'invalid_status' };
        const res = this.db.prepare(`UPDATE feedback SET status = ? WHERE id = ?`).run(status, id);
        if (res.changes === 0) return null;
        return this.get(id, { includeScreenshot: false });
    }

    count() {
        return this.db.prepare(`SELECT COUNT(*) AS n FROM feedback`).get().n;
    }

    close() {
        this.db.close();
    }

    _rowToSummary(row) {
        let state = {};
        try {
            state = JSON.parse(row.state_json || '{}');
        } catch {
            state = { _parseError: true };
        }
        return {
            id: row.id,
            createdAt: row.created_at,
            notes: row.notes,
            status: row.status,
            hasScreenshot: !!row.screenshot_file,
            state,
        };
    }
}
