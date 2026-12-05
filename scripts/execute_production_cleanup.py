import os
import sys
import shutil
import sqlite3
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, BlockAttachment, Attachment, DelayedReview
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.import_service import rollback_import_batch, get_attachment_path

prod_db_path = Path("data/trading_v2.db")
assert prod_db_path.exists(), "Production DB data/trading_v2.db does not exist!"

print("=" * 60)
print("EXECUTING CONTROLLED PRODUCTION CLEANUP FOR BATCH #1")
print(f"Target DB: {prod_db_path}")
print("=" * 60)

engine = create_engine(f"sqlite:///{prod_db_path}")
SessionLocal = sessionmaker(bind=engine)
db = SessionLocal()

# Pre-checks
init_exec_ids = {4, 5, 6, 7, 8, 9, 10}
init_idea_ids = {1, 2, 3, 4, 5}
init_acc_ids = {1, 2}

execs_pre = db.query(Execution).all()
ideas_pre = db.query(TradingIdea).all()
accs_pre = db.query(Account).all()
atts_pre = db.query(Attachment).all()
records_pre = db.query(ImportRecord).filter(ImportRecord.batch_id == 1).all()

print(f"Pre-state: Executions={len(execs_pre)}, Ideas={len(ideas_pre)}, Accounts={len(accs_pre)}, Attachments={len(atts_pre)}, Batch 1 Records={len(records_pre)}")

# Validate initial trades exist
for eid in init_exec_ids:
    ex = db.query(Execution).filter(Execution.id == eid).first()
    assert ex is not None, f"Initial Execution #{eid} missing before cleanup!"
    assert ex.account_id in init_acc_ids, f"Initial Execution #{eid} not on initial account!"

for iid in init_idea_ids:
    idea = db.query(TradingIdea).filter(TradingIdea.id == iid).first()
    assert idea is not None, f"Initial Idea #{iid} missing before cleanup!"

# Confirm which executions and ideas will be removed
batch_records_with_exec = [r for r in records_pre if r.created_execution_id is not None]
candidate_exec_ids = {r.created_execution_id for r in batch_records_with_exec}
candidate_idea_ids = {r.created_idea_id for r in batch_records_with_exec if r.created_idea_id is not None}

print(f"Identified {len(candidate_exec_ids)} executions explicitly tied to Batch #1 ImportRecords: {min(candidate_exec_ids)} to {max(candidate_exec_ids)}")
print(f"Identified {len(candidate_idea_ids)} ideas explicitly tied to Batch #1 ImportRecords: {min(candidate_idea_ids)} to {max(candidate_idea_ids)}")

assert init_exec_ids.isdisjoint(candidate_exec_ids), "Safety violation: candidate executions intersect with initial trades!"
assert init_idea_ids.isdisjoint(candidate_idea_ids), "Safety violation: candidate ideas intersect with initial ideas!"

# Execute Rollback via import_service
print("\n1. Calling rollback_import_batch(db, batch_id=1)...")
rb_res = rollback_import_batch(db, batch_id=1)
print(f"Rollback result: {rb_res}")

# 2. Cleanup unreferenced attachments created specifically during Batch 1 (created on 2026-10-21)
print("\n2. Cleaning up unreferenced attachments from Batch #1...")
referenced_att_ids = {r[0] for r in db.query(BlockAttachment.attachment_id).all()}.union(
    {r[0] for r in db.query(Execution.exit_attachment_id).filter(Execution.exit_attachment_id.isnot(None)).all()}
)

b1_unref_atts = db.query(Attachment).filter(
    ~Attachment.id.in_(referenced_att_ids),
    Attachment.id > 33  # IDs > 33 are strictly created on 2026-10-21 during Batch 1
).all()

print(f"Found {len(b1_unref_atts)} unreferenced attachments from Batch 1 to clean up.")
deleted_physical_files = 0
for att in b1_unref_atts:
    file_path = get_attachment_path(att)
    if file_path.exists():
        try:
            file_path.unlink()
            deleted_physical_files += 1
        except Exception as e:
            print(f"Warning: could not delete physical file {file_path}: {e}")
    db.delete(att)

db.commit()
print(f"Deleted {len(b1_unref_atts)} residual Attachment records and {deleted_physical_files} physical files.")

# 3. Safe deletion of Accounts 3 and 4
print("\n3. Validating and removing empty duplicate Accounts 3 and 4...")
acc3 = db.query(Account).filter(Account.id == 3).first()
acc4 = db.query(Account).filter(Account.id == 4).first()

if acc3:
    acc3_exec_cnt = db.query(Execution).filter(Execution.account_id == 3).count()
    print(f"Account #3 ('{acc3.name}') executions count: {acc3_exec_cnt}")
    assert acc3_exec_cnt == 0, f"Account #3 still has {acc3_exec_cnt} executions!"
    db.delete(acc3)
    print("Account #3 successfully deleted.")

if acc4:
    acc4_exec_cnt = db.query(Execution).filter(Execution.account_id == 4).count()
    print(f"Account #4 ('{acc4.name}') executions count: {acc4_exec_cnt}")
    assert acc4_exec_cnt == 0, f"Account #4 still has {acc4_exec_cnt} executions!"
    db.delete(acc4)
    print("Account #4 successfully deleted.")

db.commit()

# 4. Final verification
print("\n4. FINAL STATE VERIFICATION:")
total_accs_post = db.query(Account).count()
total_execs_post = db.query(Execution).count()
total_ideas_post = db.query(TradingIdea).count()
total_atts_post = db.query(Attachment).count()

fp_execs = db.query(Execution).filter(Execution.account_id == 1).all()
kf_execs = db.query(Execution).filter(Execution.account_id == 2).all()

print(f"Accounts: {total_accs_post} (Expected: 2)")
print(f"Executions: {total_execs_post} (Expected: 7)")
print(f"Ideas: {total_ideas_post} (Expected: 5)")
print(f"Attachments: {total_atts_post} (Expected: 31)")
print(f"FundingPips Acc-6 (ID 1) Executions: {len(fp_execs)} (IDs: {[e.id for e in fp_execs]})")
print(f"Key Funding (ID 2) Executions: {len(kf_execs)} (IDs: {[e.id for e in kf_execs]})")

assert total_accs_post == 2, f"Expected 2 accounts, got {total_accs_post}"
assert total_execs_post == 7, f"Expected 7 executions, got {total_execs_post}"
assert total_ideas_post == 5, f"Expected 5 ideas, got {total_ideas_post}"
assert len(fp_execs) == 3, f"Expected 3 FP executions, got {len(fp_execs)}"
assert len(kf_execs) == 4, f"Expected 4 KF executions, got {len(kf_execs)}"
assert {e.id for e in fp_execs + kf_execs} == init_exec_ids, "Initial executions mismatch!"

# Verify all initial attachments are intact and physically exist
print("\n5. Verifying initial attachments physical presence...")
initial_atts = db.query(Attachment).filter(Attachment.id <= 33).all()
missing_files = []
for att in initial_atts:
    p = get_attachment_path(att)
    if not p.exists():
        missing_files.append((att.id, att.original_filename, str(p)))
print(f"Initial attachments checked: {len(initial_atts)}. Missing files: {len(missing_files)}")
assert len(missing_files) == 0, f"Missing initial attachment files: {missing_files}"

# SQLite raw checks
raw_conn = sqlite3.connect(prod_db_path)
c = raw_conn.cursor()
c.execute("PRAGMA integrity_check")
integ = c.fetchall()
c.execute("PRAGMA foreign_key_check")
fk_check = c.fetchall()
raw_conn.close()

print(f"PRAGMA integrity_check: {integ}")
print(f"PRAGMA foreign_key_check: {fk_check}")
assert integ == [("ok",)], "Integrity check failed!"
assert len(fk_check) == 0, f"Foreign key check failed: {fk_check}"

# Verify Repeat Dry Run
print("\n6. Running repeat Dry Run check against production DB...")
from backend.services.import_parser import parse_uploaded_file
from backend.services.import_service import suggest_schema_mapping, run_dry_run_validation

revised_zip = Path(os.getenv("TEST_IMPORT_ARCHIVE_PATH", ""))
with open(revised_zip, "rb") as f:
    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(f.read(), revised_zip.name)

sugg = suggest_schema_mapping(columns=cols, sample_rows=records[:5], use_ai=False)
dry = run_dry_run_validation(db, token, sugg.mapping)
s = dry.summary
print("Repeat Dry Run validation summary on production DB:")
print(f"  Total rows: {s.total_rows}")
print(f"  Valid rows: {s.valid_rows}")
print(f"  Duplicate rows: {s.duplicate_rows}")
print(f"  Warning rows: {s.warning_rows}")
print(f"  Error rows: {s.error_rows}")

assert s.duplicate_rows == 0, f"Expected 0 duplicates, got {s.duplicate_rows}"
assert s.valid_rows == 94, f"Expected 94 valid rows, got {s.valid_rows}"

db.close()
print("\n" + "=" * 60)
print("PRODUCTION CLEANUP COMPLETED WITH 100% SUCCESS!")
print("=" * 60)
