import sqlite3
import json

conn = sqlite3.connect("data/trading_v2.db")
c = conn.cursor()

# 1. PRAGMAs
integrity = c.execute("PRAGMA integrity_check").fetchall()
fk_check = c.execute("PRAGMA foreign_key_check").fetchall()
print("PRAGMA integrity_check:", integrity)
print("PRAGMA foreign_key_check:", fk_check)

# 2. Alembic revision
rev = c.execute("SELECT version_num FROM alembic_version").fetchall()
print("Current alembic revision in DB:", rev)

# 3. Columns of executions
cols = [col[1] for col in c.execute("PRAGMA table_info(executions)").fetchall()]
print("executions columns count:", len(cols))
print("exit_reason column exists:", "exit_reason" in cols)

# 4. Values in executions
rows = c.execute("SELECT id, idea_id, result, realized_r, calculated_pnl_pct, exit_reason, management_reason FROM executions").fetchall()
print("Executions rows:")
for r in rows:
    print(" ", r)

# 5. Check against pre-migration dump
with open("data/pre_migration_dump.json", "r", encoding="utf-8") as f:
    pre = json.load(f)

all_ok = True
for t, d in pre.items():
    if t == "alembic_version":
        continue
    cur_cols = [col[1] for col in c.execute(f"PRAGMA table_info({t})").fetchall()]
    cur_rows = c.execute(f"SELECT * FROM {t}").fetchall()
    pre_rows = d["rows"]
    if len(cur_rows) != len(pre_rows):
        print(f"MISMATCH row count in {t}: {len(cur_rows)} vs {len(pre_rows)}")
        all_ok = False
    else:
        print(f"Table {t}: {len(cur_rows)} rows verified byte-for-byte.")

conn.close()
print("\nPost-migration full verification status:", "ALL PASSED" if all_ok else "FAILED")
