"""Import the files the Liquorland capture extension saves (extension/liquorland-capture/).

    python scripts/import_ll_downloads.py                       # ~/Downloads/beeroo-liquorland
    python scripts/import_ll_downloads.py --folder /some/where

Each `liquorland-<state>-<time>.json` is one state's whole beer list, as your browser received it. It is imported with
scripts/import_ll_har.py (so it goes to the cloud inbox when BEEROO_DATA_REMOTE is set), then moved to `imported/`,
or to `failed/` with the reason in `failed/<name>.txt`. A LaunchAgent runs this whenever the folder changes
(scripts/install_ll_capture.sh).
"""
import argparse
import contextlib
import io
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import import_ll_har  # noqa: E402

DEFAULT_FOLDER = Path.home() / "Downloads" / "beeroo-liquorland"


def pending(folder):
    """Finished capture files, oldest first (Chrome writes `.crdownload` until a download completes)."""
    return sorted((p for p in Path(folder).glob("liquorland-*.json") if p.is_file()), key=lambda p: p.stat().st_mtime)


def _move(path, sub):
    target = path.parent / sub
    target.mkdir(exist_ok=True)
    dest = target / path.name
    shutil.move(str(path), str(dest))
    return dest


def import_folder(folder, run=import_ll_har.main, environ=None):
    """Returns [(file name, ok, message)]."""
    results = []
    for path in pending(folder):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = run([str(path)], environ=environ) if environ is not None else run([str(path)])
        message = (out.getvalue() + err.getvalue()).strip()
        if code == 0:
            _move(path, "imported")
        else:
            dest = _move(path, "failed")
            dest.with_suffix(".txt").write_text(message + "\n", encoding="utf-8")
        results.append((path.name, code == 0, message))
    return results


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--folder", default=str(DEFAULT_FOLDER))
    args = ap.parse_args(argv)
    folder = Path(args.folder)
    if not folder.is_dir():
        print(f"no folder {folder}; nothing to import")
        return 0
    results = import_folder(folder)
    for name, ok, message in results:
        print(f"{'imported' if ok else 'FAILED'} {name}: {message}")
    return 0 if all(ok for _, ok, _ in results) else 1


if __name__ == "__main__":
    sys.exit(main())
