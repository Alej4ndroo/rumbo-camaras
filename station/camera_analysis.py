"""Análisis de cuadros reales; solo píxeles hasta calibrar las cámaras."""
import base64
import binascii
import cv2
import numpy as np


def analyze_frame(encoded):
    if not isinstance(encoded, str) or len(encoded) > 450000:
        raise ValueError("Imagen inválida o demasiado grande")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Imagen inválida") from exc
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None or image.size == 0:
        raise ValueError("No se pudo decodificar la imagen")
    height, width = image.shape[:2]
    if width > 960 or height > 720:
        raise ValueError("Resolución máxima de análisis: 960 x 720")
    # Cardboard varies from desaturated yellow/olive (webcam white balance)
    # to dark orange-brown. Hue/saturation are less tied to exposure than gray.
    candidates = _cardboard_candidates(image, width, height)
    method = "color_carton" if candidates else None
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    kernel = np.ones((3, 3), np.uint8)
    edges = cv2.morphologyEx(cv2.Canny(blur, 50, 140), cv2.MORPH_CLOSE, kernel)
    if not candidates:
        candidates = _rectangle_candidates(edges, width, height, require_quad=True)
        if candidates:
            method = "bordes"
    if not candidates:
        # A colored lid can have the same brightness as a gray table.
        # Segment saturation without assuming a particular box color.
        saturation = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)[:, :, 1]
        saturation = cv2.GaussianBlur(saturation, (5, 5), 0)
        threshold, _ = cv2.threshold(saturation, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        _, color_mask = cv2.threshold(saturation, max(35, threshold), 255, cv2.THRESH_BINARY)
        color_mask = cv2.morphologyEx(color_mask, cv2.MORPH_OPEN, kernel)
        color_mask = cv2.morphologyEx(color_mask, cv2.MORPH_CLOSE, kernel)
        candidates = _rectangle_candidates(color_mask, width, height, require_quad=True)
        if candidates:
            method = "saturacion"
    if not candidates:
        # Recover softer neutral edges; require four corners to limit texture/noise.
        soft_edges = cv2.morphologyEx(cv2.Canny(blur, 15, 45), cv2.MORPH_CLOSE, kernel)
        candidates = _rectangle_candidates(soft_edges, width, height, require_quad=True)
        if candidates:
            method = "bordes_suaves"
    result = {"anchoImagen": width, "altoImagen": height, "calibrada": False, "unidad": "px", "metodo": method, "detectado": False, "puntos": []}
    if candidates:
        _, rect, corners = max(candidates, key=lambda candidate: candidate[0])
        result.update({"detectado": True, "puntos": [[round(float(x), 1), round(float(y), 1)] for x, y in corners], "ladoMayorPx": round(max(rect[1]), 1), "ladoMenorPx": round(min(rect[1]), 1)})
    return result


def _cardboard_candidates(image, width, height):
    """Color is a prior, not semantic recognition or a trained model.

    Sweep saturation thresholds to retain pale top faces and isolate dark
    side faces from low-saturation shadows/supports. Keep only convex quads.
    No fixed box coordinates, screenshot crop or previous frame is used.
    """
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    opening = np.ones((5, 5), np.uint8)
    closing = np.ones((7, 7), np.uint8)
    candidates = []
    for saturation in (25, 45, 65, 85):
        mask = cv2.inRange(hsv, np.array([5, saturation, 25], dtype=np.uint8),
                           np.array([55, 255, 255], dtype=np.uint8))
        # Opening severs thin bridges to cables/support; closing fills small
        # gaps from print and texture without merging everything in grayscale.
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, opening)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, closing)
        candidates.extend(_rectangle_candidates(mask, width, height, require_quad=True, min_fraction=0.006))
    return candidates


def _rectangle_candidates(mask, width, height, require_quad=False, min_fraction=0.025):
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    candidates = []
    for contour in contours:
        area = cv2.contourArea(contour)
        if not (width * height * min_fraction < area < width * height * 0.85):
            continue
        if require_quad:
            polygon = cv2.approxPolyDP(contour, 0.025 * cv2.arcLength(contour, True), True)
            if len(polygon) != 4 or not cv2.isContourConvex(polygon):
                continue
        rect = cv2.minAreaRect(contour)
        rw, rh = rect[1]
        if min(rw, rh) < 15 or area / max(rw * rh, 1) < 0.7:
            continue
        corners = cv2.boxPoints(rect)
        if np.any(corners[:, 0] < 5) or np.any(corners[:, 1] < 5) or np.any(corners[:, 0] > width - 5) or np.any(corners[:, 1] > height - 5):
            continue
        candidates.append((area, rect, corners))
    return candidates
