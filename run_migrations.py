#!/usr/bin/env python3
"""Run Paper Flow SQL migrations against Supabase.

Requires DATABASE_URL or SUPABASE_DB_PASSWORD in .env (Supabase → Project Settings
→ Database → Connection string → URI).

Examples:
  python run_migrations.py
  python run_migrations.py --only schema_wallet_rpc.sql
"""

from __future__ import annotations

import argparse
import os
import sys

from dotenv import load_dotenv

from core.paths import MIGRATIONS_DIR, ROOT

load_dotenv(ROOT / ".env")

MIGRATIONS = [
    "schema.sql",
    "schema_auth.sql",
    "schema_billing.sql",
    "schema_referral_v2.sql",
    "schema_referral_program.sql",
    "schema_wallet_rpc.sql",
    "schema_pricing_settings.sql",
    "schema_razorpay.sql",
    "schema_concurrency_fixes.sql",
]


def _ref_and_key() -> tuple[str, str]:
    url = (os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
    key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_DB_PASSWORD")  # used with psql only
        or os.getenv("SUPABASE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
        or ""
    )
    if not url or not key:
        print("Missing SUPABASE_URL and key in .env")
        sys.exit(1)
    ref = url.replace("https://", "").replace("http://", "").split(".")[0]
    return ref, key


def _check_table(ref: str, key: str, table: str) -> bool:
    import requests

    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    url = f"https://{ref}.supabase.co/rest/v1/{table}?limit=0"
    try:
        return requests.get(url, headers=headers, timeout=15).status_code == 200
    except Exception:
        return False


def _run_via_rpc(ref: str, key: str, sql: str) -> tuple[bool, str]:
    import requests

    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    url = f"https://{ref}.supabase.co/rest/v1/rpc/exec_sql"
    try:
        resp = requests.post(url, headers=headers, json={"query": sql}, timeout=120)
        if resp.status_code in (200, 204):
            return True, "ok"
        return False, f"HTTP {resp.status_code}: {resp.text[:400]}"
    except Exception as exc:
        return False, str(exc)


def _database_url() -> str | None:
    db_url = os.getenv("DATABASE_URL") or os.getenv("SUPABASE_DB_URL")
    if db_url:
        return db_url
    ref, _ = _ref_and_key()
    pwd = os.getenv("SUPABASE_DB_PASSWORD") or os.getenv("POSTGRES_PASSWORD")
    if not pwd or not ref:
        return None
    hosts = [
        f"postgresql://postgres.{ref}:{pwd}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
        f"postgresql://postgres.{ref}:{pwd}@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
        f"postgresql://postgres:{pwd}@db.{ref}.supabase.co:5432/postgres",
    ]
    try:
        import psycopg2
    except ImportError:
        return hosts[0]
    for url in hosts:
        try:
            conn = psycopg2.connect(url)
            conn.close()
            return url
        except Exception:
            continue
    return hosts[0]


def _run_via_psycopg(sql: str) -> tuple[bool, str]:
    db_url = _database_url()
    if not db_url:
        return False, "no DATABASE_URL or SUPABASE_DB_PASSWORD in .env"
    try:
        import psycopg2

        conn = psycopg2.connect(db_url)
        conn.autocommit = True
        with conn.cursor() as cur:
            cur.execute(sql)
        conn.close()
        return True, "psycopg2 ok"
    except Exception as exc:
        return False, str(exc)


def _verify_wallet_rpc() -> bool:
    try:
        from storage.supabase_client import get_supabase, supabase_enabled

        if not supabase_enabled():
            return False
        get_supabase().rpc(
            "paper_flow_adjust_wallet",
            {
                "p_user_id": "00000000-0000-0000-0000-000000000000",
                "p_delta": 0,
                "p_txn_type": "topup",
            },
        ).execute()
        return True
    except Exception as exc:
        msg = str(exc)
        if "PGRST202" in msg or "Could not find the function" in msg:
            return False
        return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Apply Paper Flow SQL migrations")
    parser.add_argument(
        "--only",
        metavar="FILE",
        help="Run a single migration file (e.g. schema_wallet_rpc.sql)",
    )
    args = parser.parse_args()

    ref, key = _ref_and_key()
    print(f"Project: {ref}")

    migration_files = MIGRATIONS
    if args.only:
        migration_files = [args.only]

    checks = [
        "paper_flow_jobs",
        "paper_flow_profiles",
        "paper_flow_referral_settings",
        "paper_flow_referral_events",
    ]
    print("Table check:")
    for t in checks:
        ok = _check_table(ref, key, t)
        print(f"  {t}: {'exists' if ok else 'missing'}")

    combined = []
    for name in migration_files:
        path = MIGRATIONS_DIR / name
        if not path.exists():
            print(f"Skip missing {name}")
            continue
        combined.append(f"-- === {name} ===\n")
        combined.append(path.read_text(encoding="utf-8"))
        combined.append("\n")

    sql = "\n".join(combined)
    print(f"\nRunning {len(migration_files)} migration file(s) ({len(sql)} chars)...")

    ok, msg = _run_via_psycopg(sql)
    if ok:
        print(f"SUCCESS via psycopg2: {msg}")
    else:
        print(f"psycopg2: {msg}")
        ok, msg = _run_via_rpc(ref, key, sql)
        if ok:
            print("SUCCESS via exec_sql RPC")
        else:
            print(f"exec_sql RPC failed: {msg}")
            print("\nAdd to .env (Supabase → Settings → Database → Connection string → URI):")
            print("  DATABASE_URL=postgresql://postgres.[ref]:[password]@...")
            print("  # or SUPABASE_DB_PASSWORD=[database password]")
            print("\nOr run manually in Supabase SQL Editor:")
            print(f"  https://supabase.com/dashboard/project/{ref}/sql/new")
            for name in migration_files:
                print(f"    - {name}")
            sys.exit(1)

    if "schema_wallet_rpc.sql" in migration_files and _verify_wallet_rpc():
        print("  paper_flow_adjust_wallet RPC: OK")

    if not args.only:
        print("\nPost-migration check:")
        for t in checks:
            ok = _check_table(ref, key, t)
            print(f"  {t}: {'OK' if ok else 'STILL MISSING'}")


if __name__ == "__main__":
    main()
