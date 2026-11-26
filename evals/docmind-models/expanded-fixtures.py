"""Extra artificial scans; deterministic degradation, no customer data."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

out = Path(__file__).parent / "fixtures"
out.mkdir(exist_ok=True)
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 34)
inventory = {
    "spanish": ["SEGURO - DOCUMENTO FICTICIO", "Titular: Lucía Prueba", "Número de póliza: ES-00814", "Válido hasta: 30/09/2029"],
    "german": ["VERSICHERUNG - TESTDOKUMENT", "Versicherte: Jürgen Test", "Versicherungsnummer: DE-09132", "Gültig bis: 15.06.2029"],
    "degraded": ["PASSPORT - SYNTHETIC TEST", "Name: Camille Test", "Passport number: T0098173", "Expiry date: 26/12/2026"],
    "unreadable": [],
}
for name, lines in inventory.items():
    image = Image.new("RGB", (1000, 600), "white")
    draw = ImageDraw.Draw(image)
    for i, line in enumerate(lines):
        draw.text((55, 65 + i * 100), line, font=font, fill="black")
    if name == "degraded":
        image = image.resize((650, 390)).resize((1000, 600)).rotate(3, fillcolor="white").filter(ImageFilter.GaussianBlur(1.3))
        image = ImageEnhance.Contrast(image).enhance(0.45)
    if name == "unreadable":
        draw.rectangle((55, 65, 900, 470), fill=(90, 90, 90))
        image = image.filter(ImageFilter.GaussianBlur(25))
    image.save(out / f"{name}.png")