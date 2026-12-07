"""
Resumable dataset downloader with free-disk-space verification and SHA-256 manifest generation.
Respects dataset licenses: only downloads openly hosted archives (e.g. HIT-UAV CC-BY-4.0);
for form-gated datasets (FLIR ADAS, LLVIP) prints official manual acquisition instructions.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import urllib.request
from pathlib import Path

OPEN_DATASETS = {
    "hit-uav": {
        "name": "HIT-UAV Infrared Thermal Dataset",
        "license": "CC-BY-4.0",
        "url": "https://github.com/suojiashun/HIT-UAV-Infrared-Thermal-Dataset/archive/refs/heads/main.zip",
        "filename": "hit-uav-main.zip",
        "min_free_gb": 5.0,
    }
}

MANUAL_DATASETS = {
    "flir": (
        "FLIR ADAS Thermal Dataset requires accepting Teledyne FLIR's portal Terms of Use "
        "or authenticating with Kaggle CLI. Visit Teledyne FLIR Free Thermal Dataset portal, "
        "download the ZIP manually, and extract into <out>/flir/."
    ),
    "llvip": (
        "LLVIP (academic/non-commercial only) requires submitting the request form on "
        "https://bupt-ai-cz.github.io/LLVIP/ and citing Jia et al. (ICCV 2021). "
        "Place downloaded archive under <out>/llvip/."
    ),
}


def check_disk_space(target_dir: Path, min_free_gb: float) -> None:
    target_dir.mkdir(parents=True, exist_ok=True)
    _, _, free_bytes = shutil.disk_usage(target_dir)
    free_gb = free_bytes / (1024**3)
    if free_gb < min_free_gb:
        raise RuntimeError(f"Insufficient disk space in {target_dir}: {free_gb:.2f} GB free, need >= {min_free_gb:.2f} GB.")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(65536):
            digest.update(chunk)
    return digest.hexdigest()


def resumable_download(url: str, dest: Path, chunk_size: int = 1024 * 256) -> Path:
    existing_bytes = dest.stat().st_size if dest.exists() else 0
    headers = {"Range": f"bytes={existing_bytes}-"} if existing_bytes > 0 else {}
    req = urllib.request.Request(url, headers=headers)

    with urllib.request.urlopen(req, timeout=60) as resp:
        mode = "ab" if resp.status == 206 and existing_bytes > 0 else "wb"
        with dest.open(mode) as out:
            while chunk := resp.read(chunk_size):
                out.write(chunk)
    return dest


def main() -> None:
    parser = argparse.ArgumentParser(description="Download open thermal datasets safely.")
    parser.add_argument("--dataset", choices=["hit-uav", "flir", "llvip"], required=True)
    parser.add_argument("--out", default="./datasets/raw")
    args = parser.parse_args()

    out_root = Path(args.out)

    if args.dataset in MANUAL_DATASETS:
        print(MANUAL_DATASETS[args.dataset])
        return

    meta = OPEN_DATASETS[args.dataset]
    dest_dir = out_root / args.dataset
    check_disk_space(dest_dir, meta["min_free_gb"])
    archive_path = dest_dir / meta["filename"]

    print(f"Downloading {meta['name']} ({meta['license']}) -> {archive_path}")
    resumable_download(meta["url"], archive_path)

    manifest = {
        "dataset": args.dataset,
        "name": meta["name"],
        "license": meta["license"],
        "url": meta["url"],
        "archive": str(archive_path),
        "size_bytes": archive_path.stat().st_size,
        "sha256": sha256_file(archive_path),
    }
    manifest_path = dest_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Saved manifest -> {manifest_path}")


if __name__ == "__main__":
    main()
