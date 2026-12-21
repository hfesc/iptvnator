/**
 * Lightweight better-sqlite3 compatibility shim backed by Bun's native `bun:sqlite`.
 * Lets `dist/apps/web-backend/main.cjs` run natively on Bun with zero C++ compilation.
 */
'use strict';

const { Database: BunDatabase } = require('bun:sqlite');

function normalizeArgs(args) {
    if (args.length === 0) return [];
    if (args.length === 1 && args[0] !== null && typeof args[0] === 'object' && !Array.isArray(args[0]) && !(args[0] instanceof Uint8Array)) {
        const obj = args[0];
        const prefixed = {};
        for (const [k, v] of Object.entries(obj)) {
            if (k.startsWith(':') || k.startsWith('@') || k.startsWith('$')) {
                prefixed[k] = v;
            } else {
                prefixed[':' + k] = v;
                prefixed['@' + k] = v;
                prefixed['$' + k] = v;
            }
        }
        return [prefixed];
    }
    return args;
}

class StatementShim {
    constructor(bunStmt) {
        this._stmt = bunStmt;
        this._pluck = false;
        this._raw = false;
    }
    pluck(toggle = true) {
        this._pluck = Boolean(toggle);
        return this;
    }
    raw(toggle = true) {
        this._raw = Boolean(toggle);
        return this;
    }
    get(...args) {
        const norm = normalizeArgs(args);
        if (this._raw || this._pluck) {
            const row = this._stmt.values(...norm)[0];
            if (!row) return undefined;
            return this._pluck ? row[0] : row;
        }
        const row = this._stmt.get(...norm);
        return row === null ? undefined : row;
    }
    all(...args) {
        const norm = normalizeArgs(args);
        if (this._raw) return this._stmt.values(...norm);
        if (this._pluck) return this._stmt.values(...norm).map((r) => r[0]);
        return this._stmt.all(...norm);
    }
    run(...args) {
        const norm = normalizeArgs(args);
        const res = this._stmt.run(...norm);
        return {
            changes: res?.changes ?? 0,
            lastInsertRowid: res?.lastInsertRowid ?? 0,
        };
    }
    *iterate(...args) {
        for (const row of this.all(...args)) yield row;
    }
}

class BetterSqlite3Shim {
    constructor(filename, options = {}) {
        this._db = new BunDatabase(filename, {
            readonly: Boolean(options.readonly),
            create: !options.fileMustExist && !options.readonly,
        });
        this.open = true;
        this.inTransaction = false;
        this.name = filename;
        this.memory = filename === ':memory:';
        this.readonly = Boolean(options.readonly);
    }
    prepare(sql) {
        return new StatementShim(this._db.prepare(sql));
    }
    exec(sql) {
        this._db.exec(sql);
        return this;
    }
    pragma(source, options = {}) {
        const stmt = this._db.prepare(`PRAGMA ${source}`);
        const rows = stmt.all();
        if (options && options.simple) {
            if (!rows.length) return undefined;
            const first = rows[0];
            const keys = Object.keys(first);
            return keys.length ? first[keys[0]] : undefined;
        }
        return rows;
    }
    transaction(fn) {
        const self = this;
        const wrapped = function (...args) {
            const tx = self._db.transaction((...a) => {
                self.inTransaction = true;
                try {
                    return fn.apply(this, a);
                } finally {
                    self.inTransaction = false;
                }
            });
            return tx(...args);
        };
        wrapped.deferred = wrapped;
        wrapped.immediate = wrapped;
        wrapped.exclusive = wrapped;
        return wrapped;
    }
    function(name, optionsOrFn, maybeFn) {
        const fn = typeof optionsOrFn === 'function' ? optionsOrFn : maybeFn;
        if (typeof this._db.createFunction === 'function' && fn) {
            this._db.createFunction(name, fn);
        }
        return this;
    }
    close() {
        this._db.close();
        this.open = false;
        return this;
    }
}

module.exports = BetterSqlite3Shim;
module.exports.default = BetterSqlite3Shim;
