"""Keep Windows pytest temporary files on the workspace drive."""

import os
from pathlib import Path
from uuid import uuid4


def pytest_configure(config):
    # Windows' shared %TEMP% and a reused --basetemp can both be locked by
    # concurrent pytest/antivirus processes. Give each run an isolated path.
    if os.name == "nt" and config.option.basetemp is None:
        root = Path(__file__).resolve().parent / ".pytest-tmp"
        root.mkdir(parents=True, exist_ok=True)
        run_dir = root / f"run-{os.getpid()}-{uuid4().hex[:8]}"
        # Leave the leaf path nonexistent: pytest creates it itself. If we
        # pre-create it, pytest tries to clear/rmtree it at startup, which can
        # fail with WinError 5 on Windows even when it is empty.
        config.option.basetemp = str(run_dir)
