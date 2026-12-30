"""Render the PDF exported by LibreOffice into the portal slide format."""
import json
import sys
from pathlib import Path

import fitz

folder = Path(sys.argv[1])
slides = []
with fitz.open(folder / "source.pdf") as deck:
    if not 1 <= len(deck) <= 40:
        raise ValueError("Use 1 to 40 slides.")
    for number, page in enumerate(deck, 1):
        scale = min(1200 / page.rect.width, 2400 / page.rect.height)
        image = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
        filename = f"slide-{number}.png"
        image.save(str(folder / filename))
        slides.append(dict(file=filename, text=page.get_text(), number=number,
                           width=image.width, height=image.height))
(folder / "slides.json").write_text(json.dumps(slides), encoding="utf-8")
