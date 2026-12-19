import cv2
import os
import numpy as np
from PIL import Image

# 1. Load the sprite sheet image
image_name = "airship_quarry_spritesheet.png"
if not os.path.exists(image_name):
    print(f"Error: Could not find {image_name}. Make sure it's in this folder!")
    exit()

img = Image.open(image_name).convert("RGBA")
arr = np.array(img)
alpha = arr[:, :, 3]
h, w = alpha.shape

# 2. Exact names from your screenshots
names = [
    # Row 1 (Buildings)
    "airship_yard.png",
    "quarry.png",
    
    # Row 2 (Units)
    "airship.png",
    "miner.png"
]

# 3. Find individual asset boundaries
contours, _ = cv2.findContours((alpha > 10).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
boxes = [cv2.boundingRect(c) for c in contours]

# Filter out tiny noise and separate into Row 1 and Row 2
valid_boxes = [b for b in boxes if b[2] >= 50 and b[3] >= 50]

r1 = sorted([b for b in valid_boxes if b[1] < 500], key=lambda b: b[0])
r2 = sorted([b for b in valid_boxes if b[1] >= 500], key=lambda b: b[0])

sorted_boxes = r1 + r2

# 4. Save into assets folder
os.makedirs("assets", exist_ok=True)

print(f"Slicing {len(sorted_boxes)} airship & quarry assets...\n")

for name, (bx, by, bw, bh) in zip(names, sorted_boxes):
    pad = 8
    x1 = max(0, bx - pad)
    y1 = max(0, by - pad)
    x2 = min(w, bx + bw + pad)
    y2 = min(h, by + bh + pad)
    
    crop = img.crop((x1, y1, x2, y2))
    crop.save(f"assets/{name}")
    print(f"Saved: assets/{name} ({crop.size[0]}x{crop.size[1]})")

print("\nAll 4 assets saved successfully inside your 'assets' folder!")