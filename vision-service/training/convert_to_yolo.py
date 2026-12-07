"""
Convert COCO JSON (HIT-UAV / FLIR ADAS) or Pascal VOC XML (LLVIP) annotations
into single-class YOLO format (class 0 = person only).
"""

from __future__ import annotations

import argparse
import json
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, Iterable, List, Tuple


def clamp_norm(val: float) -> float:
    return max(0.0, min(1.0, float(val)))


def to_yolo_line(x1: float, y1: float, x2: float, y2: float, img_w: int, img_h: int) -> str | None:
    if img_w <= 0 or img_h <= 0:
        return None
    cx1 = max(0.0, min(float(img_w), x1))
    cy1 = max(0.0, min(float(img_h), y1))
    cx2 = max(0.0, min(float(img_w), x2))
    cy2 = max(0.0, min(float(img_h), y2))
    bw = cx2 - cx1
    bh = cy2 - cy1
    if bw <= 1.0 or bh <= 1.0:
        return None
    xc = clamp_norm((cx1 + bw / 2.0) / img_w)
    yc = clamp_norm((cy1 + bh / 2.0) / img_h)
    wn = clamp_norm(bw / img_w)
    hn = clamp_norm(bh / img_h)
    return f"0 {xc:.6f} {yc:.6f} {wn:.6f} {hn:.6f}"


def convert_coco(source_dir: Path, person_names: set[str], out_images: Path, out_labels: Path) -> Tuple[int, int]:
    copied = 0
    boxes_written = 0
    for json_file in source_dir.rglob("*.json"):
        if json_file.name == "manifest.json":
            continue
        data = json.loads(json_file.read_text(encoding="utf-8"))
        if "images" not in data or "annotations" not in data:
            continue

        cat_ids = {
            c["id"] for c in data.get("categories", []) if str(c.get("name", "")).strip().lower() in person_names
        }
        images_by_id = {img["id"]: img for img in data["images"]}
        ann_by_image: Dict[int, List[dict]] = {}
        for ann in data["annotations"]:
            if ann.get("category_id") in cat_ids:
                ann_by_image.setdefault(ann["image_id"], []).append(ann)

        for img_id, img_info in images_by_id.items():
            file_name = img_info["file_name"]
            candidates = list(source_dir.rglob(Path(file_name).name))
            if not candidates:
                continue
            src_img = candidates[0]
            lines: List[str] = []
            for ann in ann_by_image.get(img_id, []):
                x, y, w, h = ann["bbox"]
                line = to_yolo_line(x, y, x + w, y + h, img_info["width"], img_info["height"])
                if line:
                    lines.append(line)

            stem = f"{json_file.stem}_{src_img.stem}"
            shutil.copy2(src_img, out_images / f"{stem}{src_img.suffix.lower()}")
            (out_labels / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
            copied += 1
            boxes_written += len(lines)
    return copied, boxes_written


def convert_voc(source_dir: Path, person_names: set[str], out_images: Path, out_labels: Path) -> Tuple[int, int]:
    copied = 0
    boxes_written = 0
    for xml_file in source_dir.rglob("*.xml"):
        tree = ET.parse(xml_file)
        root = tree.getroot()
        size = root.find("size")
        if size is None:
            continue
        img_w = int(size.findtext("width", "0"))
        img_h = int(size.findtext("height", "0"))
        img_name = root.findtext("filename") or f"{xml_file.stem}.jpg"
        matches = list(source_dir.rglob(Path(img_name).name))
        if not matches:
            matches = list(source_dir.rglob(f"{xml_file.stem}.*"))
        matches = [m for m in matches if m.suffix.lower() in {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff"}]
        if not matches:
            continue

        src_img = matches[0]
        lines: List[str] = []
        for obj in root.findall("object"):
            cls_name = (obj.findtext("name") or "").strip().lower()
            if cls_name not in person_names:
                continue
            bnd = obj.find("bndbox")
            if bnd is None:
                continue
            line = to_yolo_line(
                float(bnd.findtext("xmin", "0")),
                float(bnd.findtext("ymin", "0")),
                float(bnd.findtext("xmax", "0")),
                float(bnd.findtext("ymax", "0")),
                img_w,
                img_h,
            )
            if line:
                lines.append(line)

        stem = src_img.stem
        shutil.copy2(src_img, out_images / f"{stem}{src_img.suffix.lower()}")
        (out_labels / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
        copied += 1
        boxes_written += len(lines)
    return copied, boxes_written


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert thermal annotations into single-class YOLO format.")
    parser.add_argument("--source", required=True)
    parser.add_argument("--format", choices=["coco", "voc"], required=True)
    parser.add_argument("--person-names", nargs="+", default=["person", "pedestrian", "people"])
    parser.add_argument("--out", default="./datasets/yolo_all")
    args = parser.parse_args()

    out_root = Path(args.out)
    out_images = out_root / "images"
    out_labels = out_root / "labels"
    out_images.mkdir(parents=True, exist_ok=True)
    out_labels.mkdir(parents=True, exist_ok=True)

    names = {n.strip().lower() for n in args.person_names}
    if args.format == "coco":
        imgs, boxes = convert_coco(Path(args.source), names, out_images, out_labels)
    else:
        imgs, boxes = convert_voc(Path(args.source), names, out_images, out_labels)

    print(f"Converted {imgs} image(s) and {boxes} person box(es) -> {out_root}")


if __name__ == "__main__":
    main()
