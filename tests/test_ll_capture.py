"""The Liquorland capture extension's output goes through the real importer; the folder importer moves files."""
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import import_ll_downloads as dl  # noqa: E402
import import_ll_har  # noqa: E402

NODE = shutil.which("node")


@pytest.fixture(autouse=True)
def no_real_env_file(monkeypatch):
    """Never read the developer's real ~/.config/beeroo/env (it points at the live cloud inbox)."""
    monkeypatch.setattr(import_ll_har, "load_env_file", lambda **kw: None)


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_extension_js_tests_pass_and_its_file_imports(tmp_path, capsys):
    out = tmp_path / "liquorland-act-20261205T073000.json"
    run = subprocess.run([NODE, "--test", str(ROOT / "tests/js/ll_capture_core.test.cjs")],
                         capture_output=True, text=True, env={**os.environ, "BEEROO_LL_OUT": str(out)})
    assert run.returncode == 0, run.stdout + run.stderr
    assert import_ll_har.main([str(out), "--dry-run"], environ={}) == 0
    assert "ACT: 40 of 40 products in 2 pages" in capsys.readouterr().out


def test_folder_import_moves_files_and_keeps_the_reason_for_failures(tmp_path):
    (tmp_path / "liquorland-act-1.json").write_text("[]")
    (tmp_path / "liquorland-nsw-2.json").write_text("[]")
    (tmp_path / "liquorland-wa-3.json.crdownload").write_text("")       # still downloading: left alone

    def run(argv, environ=None):
        ok = "act" in argv[0]
        print("ACT: 40 of 40 products" if ok else "error: NSW: only 10 of 900 products")
        return 0 if ok else 1

    results = dl.import_folder(tmp_path, run=run, environ={})
    assert [(n, ok) for n, ok, _ in results] == [("liquorland-act-1.json", True), ("liquorland-nsw-2.json", False)]
    assert (tmp_path / "imported" / "liquorland-act-1.json").exists()
    assert "only 10 of 900" in (tmp_path / "failed" / "liquorland-nsw-2.txt").read_text()
    assert (tmp_path / "liquorland-wa-3.json.crdownload").exists()


def test_installer_prints_valid_plists(tmp_path):
    out = subprocess.run(["sh", str(ROOT / "scripts/install_ll_capture.sh"), "--print", "--hour", "17"],
                         capture_output=True, text=True, check=True).stdout
    assert "<string>com.beeroo.ll-open</string>" in out and "<integer>17</integer>" in out
    assert "<string>com.beeroo.ll-import</string>" in out and "<key>WatchPaths</key>" in out
    if shutil.which("plutil"):
        for i, part in enumerate(out.split('<?xml')[1:]):
            f = tmp_path / f"{i}.plist"
            f.write_text('<?xml' + part)
            subprocess.run(["plutil", "-lint", str(f)], check=True, capture_output=True)
