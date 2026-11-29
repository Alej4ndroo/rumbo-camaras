import base64
import importlib.util
import unittest
from pathlib import Path

AVAILABLE = importlib.util.find_spec("cv2") is not None
if AVAILABLE:
    import cv2
    import numpy as np
    from camera_analysis import analyze_frame


@unittest.skipUnless(AVAILABLE, "OpenCV opcional no instalado")
class CameraAnalysisTests(unittest.TestCase):
    def encoded(self, image):
        ok, data = cv2.imencode(".jpg", image)
        self.assertTrue(ok)
        return base64.b64encode(data).decode("ascii")

    def test_rotated_rectangle_is_measured_in_pixels_only(self):
        image = np.zeros((480, 640, 3), dtype=np.uint8)
        corners = cv2.boxPoints(((320, 240), (260, 140), 17)).astype(np.int32)
        cv2.fillConvexPoly(image, corners, (240, 240, 240))
        result = analyze_frame(self.encoded(image))
        self.assertTrue(result["detectado"])
        self.assertFalse(result["calibrada"])
        self.assertEqual(result["unidad"], "px")
        self.assertAlmostEqual(result["ladoMayorPx"], 260, delta=6)
        self.assertAlmostEqual(result["ladoMenorPx"], 140, delta=6)
        self.assertEqual(len(result["puntos"]), 4)
        self.assertNotIn("largoCm", result)

    def test_blank_frame_does_not_keep_previous_detection(self):
        result = analyze_frame(self.encoded(np.zeros((480, 640, 3), dtype=np.uint8)))
        self.assertFalse(result["detectado"])
        self.assertEqual(result["puntos"], [])

    def test_invalid_and_oversized_frames_are_rejected(self):
        for payload in [None, "not base64!", "AAAA", "A" * 450001]:
            with self.assertRaises(ValueError):
                analyze_frame(payload)
        with self.assertRaises(ValueError):
            analyze_frame(self.encoded(np.zeros((800, 1000, 3), dtype=np.uint8)))

    def test_colored_lid_with_same_gray_brightness_as_table(self):
        for color in [(60, 60, 200), (60, 140, 60), (210, 75, 70)]:
            with self.subTest(color=color):
                brightness = int(cv2.cvtColor(np.uint8([[color]]), cv2.COLOR_BGR2GRAY)[0, 0])
                image = np.full((480, 640, 3), brightness, dtype=np.uint8)
                corners = cv2.boxPoints(((320, 240), (180, 140), 4)).astype(np.int32)
                cv2.fillConvexPoly(image, corners, color)
                image = cv2.GaussianBlur(image, (7, 7), 1.4)
                result = analyze_frame(self.encoded(image))
                self.assertTrue(result['detectado'])
                self.assertAlmostEqual(result['ladoMayorPx'], 180, delta=8)
                self.assertAlmostEqual(result['ladoMenorPx'], 140, delta=8)
                self.assertFalse(result['calibrada'])

    def test_soft_gray_edges_are_detected(self):
        image = np.full((480, 640, 3), 110, dtype=np.uint8)
        cv2.rectangle(image, (200, 170), (420, 310), (130, 130, 130), -1)
        image = cv2.GaussianBlur(image, (5, 5), 1)
        result = analyze_frame(self.encoded(image))
        self.assertTrue(result['detectado'])
        self.assertAlmostEqual(result['ladoMayorPx'], 220, delta=8)
        self.assertAlmostEqual(result['ladoMenorPx'], 140, delta=8)

    def test_flat_colored_background_does_not_become_a_box(self):
        result = analyze_frame(self.encoded(np.full((480, 640, 3), (60, 60, 200), dtype=np.uint8)))
        self.assertFalse(result['detectado'])

    def test_isoluminant_colored_circle_is_not_a_box(self):
        color = (60, 60, 200)
        brightness = int(cv2.cvtColor(np.uint8([[color]]), cv2.COLOR_BGR2GRAY)[0, 0])
        image = np.full((480, 640, 3), brightness, dtype=np.uint8)
        cv2.circle(image, (320, 240), 80, color, -1)
        self.assertFalse(analyze_frame(self.encoded(image))['detectado'])

    def test_real_side_frame_with_exposure_changes_and_shadow(self):
        path = Path(__file__).with_name("fixtures") / "carton-lateral-captura.png"
        image = cv2.imdecode(np.fromfile(str(path), dtype=np.uint8), cv2.IMREAD_COLOR)
        self.assertIsNotNone(image)
        variants = [image]
        for gain in (0.55, 0.75, 1.2, 1.4):
            variants.append(np.clip(image.astype(np.float32)*gain, 0, 255).astype(np.uint8))
        shadow = image.astype(np.float32)
        shadow[:, image.shape[1]//2:] *= 0.5
        variants.append(shadow.astype(np.uint8))
        for i, variant in enumerate(variants):
            with self.subTest(variant=i):
                result = analyze_frame(self.encoded(variant))
                self.assertTrue(result["detectado"])
                self.assertEqual(result["metodo"], "color_carton")
                self.assertAlmostEqual(result["ladoMayorPx"], 260, delta=12)
                self.assertAlmostEqual(result["ladoMenorPx"], 95, delta=14)
                center = np.mean(result["puntos"], axis=0)
                self.assertAlmostEqual(center[0], 205, delta=12)
                self.assertAlmostEqual(center[1], 144, delta=12)
                self.assertFalse(result["calibrada"])

    def test_pale_cardboard_top_and_dark_side_under_partial_shadow(self):
        for hsv_color in ((40, 48, 155), (17, 115, 100)):
            color = cv2.cvtColor(np.uint8([[hsv_color]]), cv2.COLOR_HSV2BGR)[0, 0].tolist()
            image = np.full((480,640,3), 190, dtype=np.uint8)
            cv2.rectangle(image,(200,170),(420,310),color,-1)
            cv2.putText(image,"CARTON",(230,240),cv2.FONT_HERSHEY_SIMPLEX,0.65,(40,40,40),1)
            # Separate shadow nearby plus a shadow crossing the box.
            image[330:365,215:440] = 95
            image = image.astype(np.float32)
            image[:,320:] *= 0.5
            result = analyze_frame(self.encoded(image.astype(np.uint8)))
            self.assertTrue(result["detectado"])
            self.assertEqual(result["metodo"], "color_carton")
            self.assertAlmostEqual(result["ladoMayorPx"],220,delta=8)
            self.assertAlmostEqual(result["ladoMenorPx"],140,delta=8)

    def test_thin_cardboard_side_is_not_discarded_by_top_view_area_limit(self):
        image = np.full((480,640,3), 200, dtype=np.uint8)
        cv2.rectangle(image,(235,220),(405,245),(45,75,110),-1)
        result = analyze_frame(self.encoded(image))
        self.assertTrue(result["detectado"])
        self.assertEqual(result["metodo"],"color_carton")
        self.assertAlmostEqual(result["ladoMayorPx"],170,delta=6)
        self.assertAlmostEqual(result["ladoMenorPx"],25,delta=6)

    def test_flat_brown_background_and_brown_circle_are_not_boxes(self):
        brown = (55,90,130)
        self.assertFalse(analyze_frame(self.encoded(np.full((480,640,3),brown,dtype=np.uint8)))["detectado"])
        image = np.full((480,640,3),190,dtype=np.uint8)
        cv2.circle(image,(320,240),90,brown,-1)
        self.assertFalse(analyze_frame(self.encoded(image))["detectado"])
