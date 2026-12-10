#!/usr/bin/env bash
# Payroll: Already paid + Push to Gusto. The arithmetic in node, then the flows against the mock Gusto.
# Start the app first with paying from Ops switched on (at the mock only):  MOCK_GUSTO_LIVE=1 bash scripts/ops-test/run.sh
cd "$(dirname "$0")/../.."; source scripts/ops-test/env.sh
node scripts/ops-test/gusto-math.mjs && python3 scripts/ops-test/gusto.py
