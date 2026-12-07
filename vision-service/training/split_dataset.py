"""
Sequence-aware dataset splitter preventing temporal frame leakage across train/val/test.
Groups images sharing a sequence/video stem prefix into the same split before copying.
"""

from __future__ import annotations

import argparse
import hashlib
import re
import shutil
from pathlib import Path
from typing import Dict, List


def infer_sequence_group(stem: str) -> str:
    """
    Strip trailing frame numbers (e.g. 'seq04_frame_0012' -> 'seq04_frame', 'clipA_001' -> 'clipA')
    so consecutive video frames always remain in the same dataset partition.
    """
    cleaned = re.sub(r"[_-]?\d+$", "", stem)
    return cleaned or stem


def deterministic_bucket(group_key: str, seed: int = 42) -> float:
    digest = hashlib.sha256(f"{seed}:{group_key}".encode("utf-8")).hexdigest()
    return int(digest[:8], 16) / 0xFFFFFFFF


def main() -> None:
    parser = argparse.ArgumentParser(description="Split YOLO dataset without sequence leakage.")
    parser.add_argument("--input", required=True)
    parser.add_argument("--out", default="./datasets/thermal_person_yolo")
    parser.add_argument("--train", type=float, default=0.70)
    parser.add_argument("--val", type=float, default=0.15)
    parser.add_argument("--test", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    src_root = Path(args.input)
    out_root = Path(args.out)

    groups: Dict[str, List[Path]] = {}
    for img_path in sorted((src_root / "images").glob("*")):
        if not img_path.is_file():
            continue
        group_id = infer_sequence_group(img_path.stem)
        groups.setdefault(group_id, []).append(img_path)

    counts = {"train": 0, "val": 0, "test": 0}
    for split in counts:
        (out_root / split / "images").mkdir(parents=True, exist_ok=True)
        (out_root / split / "labels").mkdir(parents=True, exist_ok=True)

    for group_id, img_list in groups.items():
        r = deterministic_bucket(group_id, seed=args.seed)
        if r < args.train:
            split = "train"
        elif r < args.train + args.val:
            split = "val"
        else:
            split = "test"

        for img_path in img_list:
            shutil.copy2(img_path, out_root / split / "images" / img_path.name)
            lbl_path = src_root / "labels" / f"{img_path.stem}.txt"
            target_lbl = out_root / split / "labels" / f"{img_path.stem}.txt"
            if lbl_path.exists():
                shutil.copy2(lbl_path, target_lbl)
            else:
                target_lbl.write_text("", encoding="utf-8")
            counts[split] += 1

    data_yaml = (
        f"path: {out_root.resolve()}\n"
        "train: train/images\n"
        "val: val/images\n"
        "test: test/images\n"
        "names:\n"
        "  0: person\n"
    )
    (out_root / "data.yaml").write_text(data_yaml, encoding="utf-8")
    print(f"Split complete (sequence-grouped, seed={args.seed}): {counts} -> {out_root / 'data.yaml'}")


if __name__ == "__main__":
    main()
