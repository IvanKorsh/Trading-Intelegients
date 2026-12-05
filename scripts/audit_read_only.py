import sqlite3
import json
from pathlib import Path

DB_PATH = Path("data/trading_v2.db")

def run_db_audit():
    print("=== READ-ONLY DATABASE AUDIT ===")
    if not DB_PATH.exists():
        print(f"ERROR: {DB_PATH} not found!")
        return

    con = sqlite3.connect(f"file:{DB_PATH.resolve().as_posix()}?mode=ro", uri=True)
    cur = con.cursor()

    # 1. Pragmas
    cur.execute("PRAGMA integrity_check;")
    print("integrity_check:", cur.fetchone()[0])

    cur.execute("PRAGMA foreign_key_check;")
    fk_res = cur.fetchall()
    print("foreign_key_check violations:", len(fk_res), fk_res)

    cur.execute("PRAGMA journal_mode;")
    print("journal_mode:", cur.fetchone()[0])

    cur.execute("PRAGMA synchronous;")
    print("synchronous:", cur.fetchone()[0])

    # 2. Alembic Version
    cur.execute("SELECT version_num FROM alembic_version;")
    rev = cur.fetchone()[0]
    print("current alembic_version:", rev)

    # 3. Tables & Row counts
    cur.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;")
    tables = [r[0] for r in cur.fetchall()]
    print(f"\nTables count: {len(tables)}")
    for t in tables:
        cur.execute(f"SELECT COUNT(*) FROM `{t}`;")
        count = cur.fetchone()[0]
        print(f"  - {t}: {count} rows")

    # 4. Check for indices
    cur.execute("SELECT name, tbl_name, sql FROM sqlite_master WHERE type='index' ORDER BY tbl_name, name;")
    indices = cur.fetchall()
    print(f"\nIndexes count: {len(indices)}")
    for idx_name, tbl, sql in indices:
        if sql:  # exclude autoindexes
            print(f"  - {tbl}.{idx_name}")

    # 5. Check nullability & columns in trading_ideas & executions
    print("\nColumns in trading_ideas:")
    cur.execute("PRAGMA table_info(trading_ideas);")
    for col in cur.fetchall():
        # cid, name, type, notnull, dflt_value, pk
        print(f"  {col[1]} ({col[2]}), notnull={col[3]}, default={col[4]}")

    print("\nColumns in executions:")
    cur.execute("PRAGMA table_info(executions);")
    for col in cur.fetchall():
        print(f"  {col[1]} ({col[2]}), notnull={col[3]}, default={col[4]}")

    # 6. Check for financial data anomalies
    print("\nExecutions Financial Data Sample:")
    cur.execute("SELECT id, idea_id, direction, actual_risk_pct, realized_r, pnl_amount, calculated_pnl_pct, result, exit_reason FROM executions;")
    for row in cur.fetchall():
        print(f"  Ex#{row[0]} (Idea {row[1]}): {row[2]} | Risk: {row[3]}% | R: {row[4]} | PnL: ${row[5]} ({row[6]}%) | Result: {row[7]} | Exit: {row[8]}")

    con.close()

if __name__ == "__main__":
    run_db_audit()
