import os
import shutil
import sqlite3
import datetime
from pathlib import Path

now_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
backup_dir = Path("data/backups")
backup_dir.mkdir(parents=True, exist_ok=True)

# 1. SQLite Online Backup
src_db = Path("data/trading_v2.db")
dst_db = backup_dir / f"trading_v2_pre_cleanup_online_{now_str}.db"

print(f"Creating SQLite online backup from {src_db} to {dst_db}...")
src_conn = sqlite3.connect(src_db)
dst_conn = sqlite3.connect(dst_db)
with dst_conn:
    src_conn.backup(dst_conn)
dst_conn.close()
src_conn.close()

# Verify integrity of backup DB
check_conn = sqlite3.connect(dst_db)
cur = check_conn.cursor()
cur.execute("PRAGMA integrity_check")
integ = cur.fetchall()
cur.execute("SELECT version_num FROM alembic_version")
alembic_rev = cur.fetchone()[0]
exec_cnt = cur.execute("SELECT COUNT(*) FROM executions").fetchone()[0]
idea_cnt = cur.execute("SELECT COUNT(*) FROM trading_ideas").fetchone()[0]
acc_cnt = cur.execute("SELECT COUNT(*) FROM accounts").fetchone()[0]
check_conn.close()

print(f"Integrity check for backup: {integ}")
print(f"Alembic revision: {alembic_rev}, Accounts: {acc_cnt}, Executions: {exec_cnt}, Ideas: {idea_cnt}")
assert integ == [("ok",)], "Backup DB integrity check failed!"
print("DB Backup verified successfully.")

# 2. Attachments Full Backup
att_src = Path("data/attachments")
att_dst = backup_dir / f"attachments_backup_pre_cleanup_{now_str}"
if att_src.exists():
    print(f"Backing up attachments from {att_src} to {att_dst}...")
    shutil.copytree(att_src, att_dst)
    file_count = len(list(att_dst.rglob("*.*")))
    print(f"Attachments backup completed: {file_count} files.")
else:
    print("Attachments dir does not exist.")

print(f"ALL PRE-CLEANUP BACKUPS COMPLETED: {dst_db}, {att_dst}")
