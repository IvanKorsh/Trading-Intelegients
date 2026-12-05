"""
One-off Data Migration Script: Merge NASDAQ tickers (NDX100 -> NQ)
Trading Intelligence V2

Performs the following cleanups:
1. Replaces instrument 'NDX100' with 'NQ' across all trading_ideas.
2. Sets instrument_category to 'Indices' for all updated ideas.
3. Updates auto-generated 'Imported: NDX100...' titles to 'Imported: NQ...'.
4. Removes 'NDX100' from the instruments catalog (Workspace -> Instruments).
5. Ensures 'NQ' instrument is active in the catalog under category 'Indices'.
"""

import sys
from pathlib import Path

# Add project root to path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import argparse
from sqlalchemy.orm import Session
from backend.database import SessionLocal
from backend.models.trade import TradingIdea
from backend.models.catalogs import Instrument

def merge_nasdaq(dry_run: bool = False):
    db: Session = SessionLocal()
    try:
        print("=" * 60)
        print("  Trading Intelligence V2 — Merge NASDAQ (NDX100 -> NQ)")
        print(f"  Mode: {'DRY-RUN (no changes committed)' if dry_run else 'LIVE EXECUTION'}")
        print("=" * 60)

        # 1. Inspect existing state
        ndx_ideas = db.query(TradingIdea).filter(TradingIdea.instrument == "NDX100").all()
        nq_ideas_before = db.query(TradingIdea).filter(TradingIdea.instrument == "NQ").count()
        ndx_instrument = db.query(Instrument).filter(Instrument.symbol == "NDX100").first()
        nq_instrument = db.query(Instrument).filter(Instrument.symbol == "NQ").first()

        print(f"\n[Audit Before Migration]")
        print(f"  - Trading ideas with NDX100: {len(ndx_ideas)}")
        print(f"  - Trading ideas with NQ:     {nq_ideas_before}")
        print(f"  - Catalog entry for NDX100:  {'Found (id=' + str(ndx_instrument.id) + ', cat=' + str(ndx_instrument.category) + ')' if ndx_instrument else 'Not found'}")
        print(f"  - Catalog entry for NQ:      {'Found (id=' + str(nq_instrument.id) + ', cat=' + str(nq_instrument.category) + ')' if nq_instrument else 'Not found'}")

        if not ndx_ideas and not ndx_instrument:
            print("\nNothing to migrate. NDX100 has already been migrated to NQ.")
            return

        # 2. Update TradingIdeas
        updated_ideas_count = 0
        updated_titles_count = 0
        print(f"\n[Updating Trading Ideas: NDX100 -> NQ, category -> 'Indices']")
        for idea in ndx_ideas:
            old_inst = idea.instrument
            old_cat = idea.instrument_category
            old_title = idea.title

            idea.instrument = "NQ"
            idea.instrument_category = "Indices"
            
            title_updated = False
            if idea.title and "NDX100" in idea.title:
                idea.title = idea.title.replace("NDX100", "NQ")
                title_updated = True
                updated_titles_count += 1

            updated_ideas_count += 1
            print(f"  - Idea #{idea.id:3d}: '{old_inst}' ({old_cat}) -> '{idea.instrument}' ({idea.instrument_category})"
                  + (f" | Title: '{old_title}' -> '{idea.title}'" if title_updated else ""))

        # 3. Clean up Instruments catalog
        deleted_instrument = False
        if ndx_instrument:
            print(f"\n[Removing Duplicate Instrument from Catalog]")
            print(f"  - Deleting instrument: id={ndx_instrument.id}, symbol='{ndx_instrument.symbol}', category='{ndx_instrument.category}'")
            db.delete(ndx_instrument)
            deleted_instrument = True

        # 4. Verify NQ in catalog
        if nq_instrument:
            if nq_instrument.category != "Indices":
                print(f"  - Updating NQ catalog category from '{nq_instrument.category}' to 'Indices'")
                nq_instrument.category = "Indices"
            if not nq_instrument.is_active:
                print(f"  - Activating NQ catalog entry")
                nq_instrument.is_active = True
        else:
            print("  - NQ not found in catalog; creating 'NQ' (Indices)")
            nq_instrument = Instrument(
                symbol="NQ",
                category="Indices",
                display_name="Nasdaq 100",
                is_active=True,
                is_favorite=False
            )
            db.add(nq_instrument)

        # 5. Commit or Rollback
        if dry_run:
            db.rollback()
            print("\n[DRY-RUN] Changes rolled back. Database was not modified.")
        else:
            db.commit()
            print("\n[SUCCESS] Transaction committed successfully to database.")

        # 6. Post-migration verification
        db_check = SessionLocal()
        try:
            ndx_remaining = db_check.query(TradingIdea).filter(TradingIdea.instrument == "NDX100").count()
            nq_total = db_check.query(TradingIdea).filter(TradingIdea.instrument == "NQ").count()
            ndx_inst_remaining = db_check.query(Instrument).filter(Instrument.symbol == "NDX100").count()
            nq_inst_check = db_check.query(Instrument).filter(Instrument.symbol == "NQ").first()

            print("\n[Verification Report]")
            print(f"  - Total trading ideas updated:         {updated_ideas_count}")
            print(f"  - Total idea titles updated:           {updated_titles_count}")
            print(f"  - NDX100 catalog instrument deleted:   {deleted_instrument}")
            print(f"  - Remaining NDX100 trading ideas:      {ndx_remaining} (Expected: 0)")
            print(f"  - Total NQ trading ideas:              {nq_total} (Expected: {nq_ideas_before + updated_ideas_count})")
            print(f"  - Remaining NDX100 catalog records:    {ndx_inst_remaining} (Expected: 0)")
            print(f"  - Active NQ catalog record:            symbol='{nq_inst_check.symbol if nq_inst_check else None}', category='{nq_inst_check.category if nq_inst_check else None}'")
            print("=" * 60)
        finally:
            db_check.close()

    except Exception as e:
        db.rollback()
        print(f"\n[ERROR] Migration failed and was rolled back: {e}", file=sys.stderr)
        raise
    finally:
        db.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Merge NDX100 into NQ in Trading Intelligence V2 database.")
    parser.add_argument("--dry-run", action="store_true", help="Simulate migration without committing changes.")
    args = parser.parse_args()

    merge_nasdaq(dry_run=args.dry_run)
