AGENTX app icons: the 3D orange X on teal, lit from the top right.
Source: scripts/app-icon.html (screenshot it at 1024x1024), then: python scripts/make-icons.py that-screenshot.png

Replace these files with your own, keeping the same names and sizes (PNG, square):
  icon-192.png            192 x 192   Android home screen and app list
  icon-512.png            512 x 512   Android splash screen and app stores
  icon-maskable-512.png   512 x 512   Android adaptive icon: keep the logo inside the middle 80%,
                                       because phones cut it into a circle, squircle or rounded square
  apple-touch-icon.png    180 x 180   iPhone and iPad home screen (no see-through corners; iOS rounds them)
  favicon-32.png           32 x 32    browser tab
  favicon-96.png           96 x 96    Google search results
  ../favicon.ico           16, 32, 48 backup browser icon

The app's name and colours are in ../manifest.webmanifest.
After replacing them, rebuild and deploy. Phones that already added AGENTX may keep the old icon
until they remove it and add it again.
