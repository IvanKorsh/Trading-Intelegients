import sqlite3
import json

src_db = "data/trading_v2.db"
conn = sqlite3.connect(src_db)
cur = conn.cursor()
tables = [t[0] for t in cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()]
data = {}
for t in sorted(tables):
    cols = [c[1] for c in cur.execute(f"PRAGMA table_info({t})").fetchall()]
    rows = cur.execute(f"SELECT * FROM {t}").fetchall()
    data[t] = {
        "cols": cols,
        "rows": [list(r) for r in rows]
    }
conn.close()

with open("data/pre_migration_dump.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2, default=str)

print("Pre-migration dump saved. Summary:")
for t, d in data.items():
    print(f"  {t}: {len(d['rows'])} rows, {len(d['cols'])} columns")
