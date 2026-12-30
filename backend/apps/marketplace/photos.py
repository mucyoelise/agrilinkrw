"""Listing photo validation and re-encoding (DEC-35).

Every upload is opened with Pillow, checked (real image, allowed format, size and pixel limits),
rotated upright, resized and saved again as a fresh JPEG. Nothing of the original file is kept:
no EXIF, no GPS position from phone cameras, no original file name.
"""

from io import BytesIO

from django.core.files.base import ContentFile
from django.utils.translation import gettext_lazy as _
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

MAX_BYTES = 5 * 1024 * 1024
MAX_SIDE = 1600
MAX_PIXELS = 40_000_000  # refuse "decompression bomb" images
ALLOWED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})

Image.MAX_IMAGE_PIXELS = MAX_PIXELS


def clean_photo(upload) -> ContentFile:
    if upload.size > MAX_BYTES:
        raise ValidationError({"image": [_("Photos must be 5 MB or smaller.")]})
    try:
        with Image.open(upload) as original:
            if original.format not in ALLOWED_FORMATS:
                raise ValidationError({"image": [_("Use a JPEG, PNG or WebP photo.")]})
            if original.width * original.height > MAX_PIXELS:
                raise ValidationError({"image": [_("This photo is too large.")]})
            image = ImageOps.exif_transpose(original)
            image.load()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError):
        raise ValidationError({"image": [_("This file is not a valid photo.")]}) from None

    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        background = Image.new("RGB", image.size, (255, 255, 255))
        background.paste(image, mask=image.getchannel("A"))
        image = background
    else:
        image = image.convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))

    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=85, optimize=True)  # no exif= → metadata dropped
    return ContentFile(buffer.getvalue(), name="photo.jpg")
