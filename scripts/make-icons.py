# Makes the app icon sizes from a 1024x1024 screenshot of scripts/app-icon.html
# usage: python scripts/make-icons.py path/to/icon-1024.png
import sys
from PIL import Image, ImageDraw

src = Image.open(sys.argv[1]).convert('RGBA')
out = 'client/public/app-icons/'

def rounded(im, r):
    # see-through rounded corners, like the old icons
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), r, fill=255)
    im = im.copy()
    im.putalpha(m)
    return im

big = rounded(src, int(1024 * 0.22))
for n, s in [('icon-512.png', 512), ('icon-192.png', 192), ('favicon-96.png', 96), ('favicon-32.png', 32)]:
    big.resize((s, s), Image.LANCZOS).save(out + n)
# the backup browser icon at /favicon.ico
big.resize((48, 48), Image.LANCZOS).save('client/public/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
# full squares: phones and iPhones cut their own shape
src.resize((512, 512), Image.LANCZOS).save(out + 'icon-maskable-512.png')
src.convert('RGB').resize((180, 180), Image.LANCZOS).save(out + 'apple-touch-icon.png')
print('icons written')
