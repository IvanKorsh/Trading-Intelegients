import sqlite3
import shutil
import os
import subprocess

src_db = "data/trading_v2.db"
test_db = "data/test_migration_exit_reason.db"

if os.path.exists(test_db):
    os.remove(test_db)

shutil.copyfile(src_db, test_db)
print(f"Copied {src_db} to {test_db}")

def dump_table_counts(db_path):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    tables = [t[0] for t in cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()]
    stats = {}
    for t in sorted(tables):
        rows = cur.execute(f"SELECT * FROM {t}").fetchall()
        cols = [c[1] for c in cur.execute(f"PRAGMA table_info({t})").fetchall()]
        stats[t] = {
            "count": len(rows),
            "cols": cols,
            "rows": rows
        }
    conn.close()
    return stats

before = dump_table_counts(test_db)
print("\nBefore migration table counts:")
for t, st in before.items():
    print(f"  {t}: {st['count']} rows, cols={len(st['cols'])}")

# Run alembic upgrade on test_db
env = os.environ.copy()
env["DATABASE_URL"] = f"sqlite:///{test_db}"

res = subprocess.run(["python", "-m", "alembic", "upgrade", "head"], env=env, capture_output=True, text=True)
print("\nAlembic upgrade returncode:", res.returncode)
print("STDOUT:", res.stdout.strip())
if res.stderr.strip():
    print("STDERR:", res.stderr.strip())

after = dump_table_counts(test_db)
print("\nAfter migration table counts:")
for t, st in after.items():
    print(f"  {t}: {st['count']} rows, cols={len(st['cols'])}")

# Deep row comparison across all business tables
print("\n=== DETAILED TABLE-BY-TABLE COMPARISON ===")
conn_migr = sqlite3.connect(test_db)

all_ok = True
for t in before.keys():
    if t == "alembic_version":
        continue
    orig_cols = before[t]["cols"]
    migr_cols = [c[1] for c in conn_migr.execute(f"PRAGMA table_info({t})").fetchall()]
    
    orig_rows = before[t]["rows"]
    migr_rows = conn_migr.execute(f"SELECT * FROM {t}").fetchall()
    
    if len(orig_rows) != len(migr_rows):
        print(f"ERROR: Row count mismatch in {t}: {len(orig_rows)} vs {len(migr_rows)}")
        all_ok = False
        continue

    if t == "executions":
        if "exit_reason" not in migr_cols:
            print("ERROR: exit_reason column is missing from executions!")
            all_ok = False
        else:
            print(f"OK: executions contains exit_reason column (total cols: {len(migr_cols)} vs original {len(orig_cols)})")
            # Verify every row has exit_reason is None
            exit_reasons = conn_migr.execute("SELECT id, exit_reason FROM executions").fetchall()
            print("Executions (id, exit_reason):", exit_reasons)
            for eid, er in exit_reasons:
                if er is not None:
                    print(f"ERROR: Execution #{eid} has unexpected exit_reason: {er}")
                    all_ok = False

    common_cols = [c for c in orig_cols if c in migr_cols]
    col_str = ", ".join(common_cols)
    col_indices = [orig_cols.index(c) for c in common_cols]
    
    # Project before rows onto common cols
    r_orig_proj = [tuple(row[i] for i in col_indices) for row in orig_rows]
    
    q_migr = f"SELECT {col_str} FROM {t} ORDER BY rowid"
    r_migr = conn_migr.execute(q_migr).fetchall()
    
    if r_orig_proj != r_migr:
        print(f"ERROR: Data corrupted in table {t}!")
        all_ok = False
    else:
        print(f"OK: Table {t} verified: {len(r_orig_proj)} rows identical across all {len(common_cols)} common columns.")

conn_migr.close()

# Cleanup test_db
if os.path.exists(test_db):
    os.remove(test_db)

print(f"\nFinal Migration Verification Status: {'ALL PASSED' if all_ok else 'FAILED'}")
