import sys
import sqlite3
from pathlib import Path

def check_db(db_path: str):
    p = Path(db_path)
    if not p.exists():
        print("not_found|0|none|none|0")
        return

    con = sqlite3.connect(f"file:{p.resolve().as_posix()}?mode=ro", uri=True)
    cur = con.cursor()
    cur.execute("PRAGMA integrity_check")
    integ = cur.fetchone()[0]
    cur.execute("PRAGMA foreign_key_check")
    fks = cur.fetchall()
    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='alembic_version'")
    has_alembic = bool(cur.fetchone())
    rev = "none"
    if has_alembic:
        cur.execute("SELECT version_num FROM alembic_version LIMIT 1")
        row = cur.fetchone()
        if row:
            rev = row[0]

    cur.execute("PRAGMA table_info('executions')")
    cols = [r[1] for r in cur.fetchall()]
    has_exit_col = "1" if "exit_attachment_id" in cols else "0"
    con.close()

    head_rev = "none"
    try:
        from alembic.config import Config
        from alembic.script import ScriptDirectory
        cfg = Config("alembic.ini")
        script_dir = ScriptDirectory.from_config(cfg)
        heads = script_dir.get_heads()
        if heads:
            head_rev = heads[0]
    except Exception:
        pass

    print(f"{integ}|{len(fks)}|{rev}|{head_rev}|{has_exit_col}")

if __name__ == "__main__":
    db_file = sys.argv[1] if len(sys.argv) > 1 else "data/trading_v2.db"
    check_db(db_file)
