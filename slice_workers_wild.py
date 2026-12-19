import cv2
import os
import numpy as np
from PIL import Image

# 1. Load the sprite sheet image
image_name = "workers_wild_spritesheet.png"
if not os.path.exists(image_name):
    print(f"Error: Could not find {image_name}. Make sure it's in this folder!")
    exit()

img = Image.open(image_name).convert("RGBA")
arr = np.array(img)
alpha = arr[:, :, 3]
h, w = alpha.shape

# 2. Exact names from your screenshot
names = [
    "blacksmith.png",
    "farmer.png",
    "deer.png",
    "bear.png",
    "dryad.png"
]

# 3. Find individual sprite boundaries
contours, _ = cv2.findContours((alpha > 10).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
boxes = [cv2.boundingRect(c) for c in contours]

# Filter out tiny noise and sort from left to right
valid_boxes = sorted([b for b in boxes if b[2] >= 15 and b[3] >= 15], key=lambda b: b[0])

# 4. Save into assets folder
os.makedirs("assets", exist_ok=True)

print(f"Slicing {len(valid_boxes)} workers & wild units...\n")

for name, (bx, by, bw, bh) in zip(names, valid_boxes):
    pad = 6
    x1 = max(0, bx - pad)
    y1 = max(0, by - pad)
    x2 = min(w, bx + bw + pad)
    y2 = min(h, by + bh + pad)
    
    crop = img.crop((x1, y1, x2, y2))
    crop.save(f"assets/{name}")
    print(f"Saved: assets/{name} ({crop.size[0]}x{crop.size[1]})")

print("\nDone! All 5 worker and wildlife units saved inside your 'assets' folder.")