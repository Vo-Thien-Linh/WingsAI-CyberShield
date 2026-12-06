#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
E2E_DIR="$ROOT_DIR/tests/e2e"
VENV_DIR="$E2E_DIR/.venv"
PYTHON_EXE="$VENV_DIR/bin/python"
PIP_EXE="$VENV_DIR/bin/pip"
PYTEST_EXE="$VENV_DIR/bin/pytest"

DO_RESET_DB=0
PYTEST_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --headless)
      export HEADLESS="true"
      shift
      ;;
    --reset-db)
      DO_RESET_DB=1
      shift
      ;;
    --browser)
      export BROWSER="${2:?Thieu ten trinh duyet sau --browser (chrome|edge|firefox)}"
      shift 2
      ;;
    *)
      PYTEST_ARGS+=("$1")
      shift
      ;;
  esac
done

echo "==================================================================="
echo "  WINGS E2E SELENIUM TEST RUNNER (E2E-01 -> E2E-06)"
echo "==================================================================="

if ! command -v python3 >/dev/null 2>&1; then
  echo "[LOI] Khong tim thay python3 trong PATH. Vui long cai Python 3.10+ truoc!"
  exit 1
fi

if [[ ! -x "$PYTHON_EXE" ]]; then
  echo "[1/4] Tao moi truong ao Python tai tests/e2e/.venv ..."
  python3 -m venv "$VENV_DIR"
fi

if [[ ! -x "$PYTEST_EXE" ]]; then
  echo "[2/4] Cai dat thu vien E2E tu tests/e2e/requirements.txt ..."
  "$PIP_EXE" install -r "$E2E_DIR/requirements.txt"
else
  echo "[1-2/4] Moi truong ao tests/e2e/.venv da san sang."
fi

if [[ "$DO_RESET_DB" -eq 1 ]]; then
  echo "[2.5/4] Reset Staging Database ve trang thai sach ..."
  (cd "$ROOT_DIR/backend" && node scripts/initializeStagingDatabase.js --reset)
fi

echo "[3/4] Don anh chup man hinh cu trong tests/e2e/reports/screenshots ..."
rm -rf "$E2E_DIR/reports/screenshots"
mkdir -p "$E2E_DIR/reports/screenshots"

echo "[4/4] Dang chay Selenium E2E Tests (can start-staging dang bat)..."
echo ""
set +e
(cd "$ROOT_DIR" && "$PYTEST_EXE" tests/e2e "${PYTEST_ARGS[@]}")
TEST_EXIT=$?
set -e

echo ""
echo "==================================================================="
if [[ "$TEST_EXIT" -eq 0 ]]; then
  echo "  KET QUA: PASS TOAN BO CAC LUONG E2E!"
else
  echo "  KET QUA: CO LUONG FAILED (exit code: $TEST_EXIT)"
fi
echo "  - Bao cao HTML:  $E2E_DIR/reports/e2e_report.html"
echo "  - Anh bang chung: $E2E_DIR/reports/screenshots/"
echo "==================================================================="

exit "$TEST_EXIT"
