import sys
import argparse
import logging
from pathlib import Path

# Add project root to sys.path
BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from backend.config import settings, extract_sqlite_path, PROD_DB_PATH
from backend.services.backup_service import (
    preview_restore,
    execute_restore,
    list_all_backups,
    check_sqlite_integrity,
    get_alembic_revision,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("offline_restore")

def main():
    parser = argparse.ArgumentParser(description="Trading Intelligence V2 — Offline Disaster Recovery Helper")
    parser.add_argument("--list", action="store_true", help="List all available backups")
    parser.add_argument("--preview", type=str, help="Preview a specific backup file without restoring")
    parser.add_argument("--restore", type=str, help="Restore the specified backup filename")
    parser.add_argument("--target-db", type=str, default=None, help="Target database path (defaults to settings.DB_PATH)")
    parser.add_argument("--confirm-production", action="store_true", help="Explicit confirmation to restore into production DB")

    args = parser.parse_args()

    if args.list:
        backups = list_all_backups()
        print(f"\nFound {len(backups)} backups in {settings.BACKUPS_DIR}:")
        print("-" * 80)
        for b in backups:
            status = "VALID" if b.get("is_valid") else f"INVALID ({b.get('error')})"
            rev = b.get("alembic_revision") or "N/A"
            ideas = b.get("database_stats", {}).get("trading_ideas", "?")
            print(f"[{b['created_at'][:19]}] {b['filename']} ({b['size_bytes']//1024} KB) | Rev: {rev} | Ideas: {ideas} | {status}")
        print("-" * 80)
        return

    if args.preview:
        try:
            prev = preview_restore(args.preview, Path(args.target_db) if args.target_db else None)
            print("\n=== Backup Restore Preview ===")
            print(f"Backup file:        {prev['backup_filename']} ({prev['backup_type']})")
            print(f"Created at:         {prev['created_at']}")
            print(f"Note:               {prev['note']}")
            print(f"Backup revision:    {prev['backup_revision']}")
            print(f"Current revision:   {prev['current_revision']}")
            print(f"Schema compatible:  {prev['schema_compatible']}")
            print(f"Attachments count:  {prev['attachments_in_backup']}")
            print(f"Stats (Backup):     {prev['backup_stats']}")
            print(f"Stats (Current):    {prev['current_stats']}")
            print("==============================\n")
        except Exception as e:
            print(f"Error previewing backup: {e}")
            sys.exit(1)
        return

    if args.restore:
        target = extract_sqlite_path(args.target_db or settings.DB_PATH)
        is_prod = (target == PROD_DB_PATH)

        if is_prod and not args.confirm_production:
            print("\n[SECURITY ABORT] You are attempting to restore into the PRODUCTION database:")
            print(f"Target: {target}")
            print("To proceed, you must pass --confirm-production.")
            sys.exit(2)

        print(f"\n[STARTING RESTORE] Restoring '{args.restore}' -> '{target}'...")
        try:
            res = execute_restore(
                backup_filename=args.restore,
                target_db=target,
                allow_production_override=args.confirm_production
            )
            print("\n[RESTORE SUCCESSFUL]")
            print(f"Target DB:            {res['target_database']}")
            print(f"Safety copy saved at: {res['safety_backup_created']}")
            print(f"Restored revision:    {res['restored_alembic_revision']}")
            print(f"Restored stats:       {res['restored_stats']}")
            print(f"Restored attachments: {res['restored_attachments_count']}")
            print("\nNOTICE: Please restart the application if the backend server was running.\n")
        except Exception as e:
            print(f"\n[RESTORE FAILED] Error: {e}\n")
            sys.exit(1)
        return

    parser.print_help()

if __name__ == "__main__":
    main()
