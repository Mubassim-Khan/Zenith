import base64, io, sys
from PIL import Image
# a note holds 4,096 characters, so each picture goes out in up to five parts
for k in sys.argv[1:]:
    try:
        im = Image.open(f'shots/{k}.png').convert('RGB'); im.thumbnail((360, 800))
        for q in (60, 45, 30, 18, 8, 2):
            b = io.BytesIO(); im.save(b, 'WEBP', quality=q); t = base64.b64encode(b.getvalue()).decode()
            if len(t) <= 20000: break
        for i in range(0, len(t), 4000): print(f'::notice title=pic {k} {i // 4000}::{t[i:i + 4000]}')
    except Exception as e: print(f'::warning::{k}: {e}')
