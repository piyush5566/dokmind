"""Synthetic fixtures only. Never reads customer documents."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

out = Path(__file__).parent / "fixtures"
out.mkdir(exist_ok=True)
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 34)
for name, lines, blur in [
    ("passport", ["PASSPORT — SYNTHETIC TEST", "Name: Camille Test", "Passport number: T0098173", "Expiry date: 26/12/2026"], False),
    ("insurance", ["ASSURANCE — DOCUMENT FICTIF", "Nom: Élodie Test", "Police: FR-00429", "Date d'expiration: 31/08/2028"], True),
]:
    image = Image.new("RGB", (1000, 600), "white")
    draw = ImageDraw.Draw(image)
    for i, text in enumerate(lines):
        draw.text((55, 65 + i * 100), text, font=font, fill="black")
    if blur:
        image = image.rotate(1.2, fillcolor="white").filter(ImageFilter.GaussianBlur(0.8))
    image.save(out / f"{name}.png")