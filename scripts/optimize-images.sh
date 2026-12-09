#!/bin/sh
# Conversion des images en WebP redimensionné au moment du build Docker.
# Les JPG sources restent dans le dépôt ; le bundle servi passe de ~21 Mo à ~2 Mo.
set -e
cd "$(dirname "$0")/../src/assets/images"
for f in *.jpg; do
  [ -e "$f" ] || continue
  out="${f%.jpg}.webp"
  case "$f" in
    bg_*) cwebp -quiet -q 75 -resize 768 0 "$f" -o "$out" ;;
    *)    cwebp -quiet -q 80 -resize 512 512 "$f" -o "$out" ;;
  esac
  rm "$f"
done
sed -i 's/\.jpg/.webp/g' index.ts
echo "Images optimisées en WebP."
