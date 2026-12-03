import copy
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from hardware import Hardware, dimensions, vertical_px, positive


def frame(w, h, device):
    return {"detectado": True, "deviceId": device, "anchoImagen": 640, "altoImagen": 480,
            "puntos": [[100, 100], [100+w, 100], [100+w, 100+h], [100, 100+h]],
            "ladoMayorPx": max(w, h), "ladoMenorPx": min(w, h)}


class FakePort:
    is_open = True
    def __init__(self):
        self.lines = []
        self.writes = []
    def reset_input_buffer(self):
        self.lines = []
    def readline(self, _size=160):
        return self.lines.pop(0) if self.lines else b"RAW,1,142000\n"
    def write(self, value):
        self.writes.append(value)
        if value.startswith(b"HELLO"):
            self.lines.append(b"RUMBO,1\n")
        if value.startswith((b"SHOW", b"WEIGHT")):
            self.lines += [b"RAW,1,142000\n", b"ACK,wrong123\n", b"ACK," + value.split(b",")[1] + b"\n"]
    def flush(self):
        pass
    def close(self):
        self.is_open = False


class HardwareTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "config.json"
        self.hw = Hardware(self.path)
        weight_patch = patch.object(self.hw, "send_weight", return_value={"confirmado": True})
        self.weight_sender = weight_patch.start()
        self.addCleanup(weight_patch.stop)
        self.top = frame(200, 100, "top")
        self.side = frame(200, 50, "side")
        self.set_frames()
        self.hw.control({"comando": "calibrar_camaras", "sesion": "a",
                         "largoCm": 20, "anchoCm": 10, "altoCm": 5, "alturaCamaraCm": 50})
        self.hw.config.update(tara=100000, cuentasPorKg=42000, puerto="COM8")
    def set_frames(self):
        self.hw.frames = {("a", "superior"): (time.monotonic(), self.top),
                          ("a", "lateral"): (time.monotonic(), self.side)}
    @patch.object(Hardware, "ports", return_value=[])
    def test_calibration_persists_without_images(self, _ports):
        config = json.loads(self.path.read_text())
        self.assertEqual(config["camaras"]["superior"]["pxPorCm"], 10)
        self.assertNotIn("puntos", self.path.read_text())
        self.assertEqual(Hardware(self.path).config["camaras"], config["camaras"])
    def test_perspective_correction_and_tall_side(self):
        dims = dimensions(frame(225, 112.5, "top"), frame(200, 100, "side"), self.hw.config["camaras"])
        self.assertEqual(dims, {"largoCm": 20, "anchoCm": 10, "altoCm": 10})
        self.assertEqual(vertical_px(frame(30, 120, "side")), 120)
    def test_changed_camera_or_resolution_requires_recalibration(self):
        for top in (frame(200, 100, "other"), {**self.top, "anchoImagen": 320}):
            with self.assertRaisesRegex(ValueError, "Cambió"):
                dimensions(top, self.side, self.hw.config["camaras"])
    def test_stale_missing_or_foreign_frames_never_measure(self):
        with self.assertRaises(ValueError):
            self.hw.pair("other-user")
        self.hw.frames[("a", "superior")] = (time.monotonic() - 7, self.top)
        with self.assertRaises(ValueError):
            self.hw.pair("a")
        self.set_frames()
        self.top["detectado"] = False
        with self.assertRaises(ValueError):
            self.hw.pair("a")
    def test_same_camera_is_rejected(self):
        self.side["deviceId"] = "top"
        with self.assertRaisesRegex(ValueError, "diferentes"):
            self.hw.pair("a")
    def test_negative_scale_factor_is_supported(self):
        self.hw.config["cuentasPorKg"] = -42000
        with patch.object(self.hw, "samples", return_value=[58000]*15), patch.object(self.hw, "send", return_value={}):
            self.assertEqual(self.hw.measure({"sesion": "a"})["pesoKg"], 1)
    def test_real_weight_dimensions_and_confirmed_display(self):
        port = FakePort()
        with patch.object(self.hw, "connect", return_value=port):
            result = self.hw.measure({"sesion": "a"})
            self.assertFalse(result["simulado"])
            self.assertEqual(result["pesoKg"], 1)
            self.assertEqual(result["volumenCm3"], 1000)
            self.assertTrue(result["pantalla"]["confirmado"])
            self.assertIn(b",PENDIENTE\n", port.writes[-1])
            self.assertEqual(result["pantalla"]["lineas"][0], "PENDIENTE DE IA")
            display = self.hw.display({"medicion": result, "medio": "motocicleta"})
            self.assertTrue(display["confirmado"])
            self.assertIn(b",motocicleta\n", port.writes[-1])
    def test_vehicle_comes_from_the_system_for_the_same_package(self):
        port = FakePort()
        measurement = {"pesoKg": 1.25, "largoCm": 20, "anchoCm": 10, "altoCm": 5}
        with patch.object(self.hw, "connect", return_value=port):
            for medium in ("motocicleta", "bicicleta", "camioneta", "dron"):
                response = self.hw.display({"medicion": measurement, "medio": medium})
                fields = port.writes[-1].decode("ascii").strip().split(",")
                self.assertEqual(fields[2:6], ["1.250", "20.000", "10.000", "5.000"])
                self.assertEqual(fields[-1], medium)
                self.assertEqual(response["lineas"][1], medium.upper())
            self.hw.display({"medicion": measurement, "medio": None})
            self.assertTrue(port.writes[-1].endswith(b",SIN_OPCION\n"))

    def test_live_measurement_preserves_confirmed_vehicle_for_same_package(self):
        port = FakePort()
        with patch.object(self.hw, "connect", return_value=port):
            measured = self.hw.measure({"sesion": "a"})
            self.hw.display({"medicion": measured, "medio": "motocicleta"})
            again = self.hw.measure({"sesion": "a"})
        self.assertTrue(again["pantalla"]["confirmado"])
        self.assertTrue(port.writes[-1].endswith(b",motocicleta\n"))
        self.assertEqual(again["pantalla"]["lineas"], ["RECOMENDADO:", "MOTOCICLETA"])

    def test_missing_camera_frames_preserve_display_but_do_not_invent_api_dimensions(self):
        port = FakePort()
        with patch.object(self.hw, "connect", return_value=port):
            measured = self.hw.measure({"sesion": "a"})
            self.hw.display({"medicion": measured, "medio": "bicicleta"})
            self.hw.frames.clear()
            partial = self.hw.measure({"sesion": "a"})
        self.assertFalse(partial["completa"])
        self.assertNotIn("largoCm", partial)
        self.assertEqual(partial["pantalla"]["lineas"][1], "BICICLETA")
        self.assertTrue(port.writes[-1].endswith(b",bicicleta\n"))

    def test_changed_removed_unstable_or_resized_package_clears_vehicle(self):
        reference = {"pesoKg": 1, "largoCm": 20, "anchoCm": 10, "altoCm": 5}
        for weight, stable, dims in [(1.2, True, None), (0, True, None), (1, False, None),
                                     (1, True, {"largoCm": 30, "anchoCm": 10, "altoCm": 5})]:
            port = FakePort()
            with patch.object(self.hw, "connect", return_value=port):
                self.hw.display({"medicion": reference, "medio": "motocicleta"})
                self.hw.display_reading(weight, stable, dims)
            self.assertIsNone(self.hw.recommendation)
            if dims:
                self.assertTrue(port.writes[-1].endswith(b",PENDIENTE\n"))
            else:
                self.weight_sender.assert_called_with(weight, stable)

    def test_expired_quote_and_failed_delivery_cannot_set_vehicle(self):
        reference = {"pesoKg": 1, "largoCm": 20, "anchoCm": 10, "altoCm": 5}
        port = FakePort()
        with patch.object(self.hw, "connect", return_value=port):
            self.hw.display({"medicion": reference, "medio": "motocicleta"})
            self.hw.recommendation["created"] -= 901
            self.hw.display_reading(1, True, reference)
        self.assertIsNone(self.hw.recommendation)
        self.assertTrue(port.writes[-1].endswith(b",PENDIENTE\n"))
        with patch.object(self.hw, "send", side_effect=ValueError("No ACK")):
            with self.assertRaises(ValueError):
                self.hw.display({"medicion": reference, "medio": "dron"})
        self.assertIsNone(self.hw.recommendation)

    def test_live_weight_usb_packet_including_zero_negative_and_unstable(self):
        port = FakePort()
        with patch.object(self.hw, "connect", return_value=port):
            for weight, stable in ((0.5, True), (0, True), (-0.003, False)):
                result = Hardware.send_weight(self.hw, weight, stable)
                packet = port.writes[-1].decode("ascii").strip().split(",")
                self.assertEqual(packet[0], "WEIGHT")
                self.assertEqual(float(packet[2]), weight)
                self.assertEqual(packet[3], str(int(stable)))
                self.assertTrue(result["confirmado"])
                self.assertLess(len(port.writes[-1]), 64)

    def test_display_failure_does_not_discard_live_weight(self):
        self.hw.config["camaras"] = None
        with patch.object(self.hw, "samples", return_value=[142000]*15):
            self.weight_sender.side_effect = ValueError("Sin confirmación de pantalla")
            result = self.hw.measure({"sesion": "a"})
            self.assertEqual(result["pesoKg"], 1)
            self.assertIsNone(result["pantalla"])
            self.assertIn("confirmación", result["errorPantalla"])

    def test_unstable_weight_is_visible_but_cannot_be_quoted(self):
        with patch.object(self.hw, "samples", return_value=[142000, 180000]*8):
            result = self.hw.measure({"sesion": "a"})
            self.assertFalse(result["completa"])
            self.assertFalse(result["estable"])
            self.assertIn("pesoKg", result)
            self.assertNotIn("largoCm", result)

    def test_overload_is_rejected(self):
        with patch.object(self.hw, "samples", return_value=[600000]*15), self.assertRaises(ValueError):
            self.hw.measure({"sesion": "a"})

    def test_weight_arrives_without_camera_calibration(self):
        self.hw.config["camaras"] = None
        with patch.object(self.hw, "samples", return_value=[142000]*15):
            result = self.hw.measure({"sesion": "a"})
        self.assertEqual(result["pesoKg"], 1)
        self.assertFalse(result["completa"])
        self.assertIn("calibrar las cámaras", result["estadoMedidas"])
        self.assertNotIn("volumenL", result)
        self.weight_sender.assert_called_with(1, True)
        self.assertTrue(result["pantalla"]["confirmado"])

    def test_weight_arrives_without_a_detected_box_or_at_zero(self):
        self.hw.frames.clear()
        with patch.object(self.hw, "samples", return_value=[142000]*15):
            self.assertEqual(self.hw.measure({"sesion": "a"})["pesoKg"], 1)
        with patch.object(self.hw, "samples", return_value=[100000]*15):
            result = self.hw.measure({"sesion": "a"})
            self.assertEqual(result["pesoKg"], 0)
            self.assertFalse(result["completa"])

    def test_no_calibration_has_no_simulated_fallback(self):
        self.hw.config["tara"] = None
        with self.assertRaisesRegex(ValueError, "Calibra"):
            self.hw.measure({"sesion": "a"})
    def test_unstable_tare_keeps_previous_calibration(self):
        previous = copy.deepcopy(self.hw.config)
        with patch.object(self.hw, "samples", return_value=[100000, 121000] * 8):
            with self.assertRaisesRegex(ValueError, "quieta"):
                self.hw.control({"comando": "tara"})
        self.assertEqual(self.hw.config, previous)

    def test_negative_weight_reports_zero_adjustment_and_still_reaches_display(self):
        with patch.object(self.hw, "samples", return_value=[58000] * 15):
            result = self.hw.measure({"sesion": "a"})
        self.assertEqual(result["pesoKg"], -1)
        self.assertFalse(result["completa"])
        self.assertIn("realiza la tara", result["estadoMedidas"])
        self.weight_sender.assert_called_with(-1, True)

    def test_tare_then_known_mass_calculates_factor(self):
        with patch.object(self.hw, "samples", return_value=[100000]*15):
            self.hw.control({"comando": "tara"})
        with patch.object(self.hw, "samples", return_value=[121000]*15):
            self.hw.control({"comando": "calibrar_peso", "masaKg": 0.5})
        self.assertEqual(self.hw.config["cuentasPorKg"], 42000)
    @patch.object(Hardware, "ports", return_value=[{"puerto": "COM3", "nombre": "USB-SERIAL CH340"}])
    def test_com_change_preserves_scale_and_camera_calibration(self, _ports):
        calibration = dict(self.hw.config["camaras"])
        expected_tare = self.hw.config["tara"]
        expected_factor = self.hw.config["cuentasPorKg"]
        expected_factor = self.hw.config["cuentasPorKg"]
        self.hw.control({"comando": "puerto", "puerto": "COM3"})
        self.assertEqual(self.hw.config["tara"], expected_tare)
        self.assertEqual(self.hw.config["cuentasPorKg"], expected_factor)
        self.assertEqual(self.hw.config["camaras"], calibration)
        saved = json.loads(self.path.read_text())
        self.assertEqual(saved["calibracionBasculaGuardada"]["cuentasPorKg"], expected_factor)

    @patch.object(Hardware, "ports", return_value=[{"puerto": "COM3", "nombre": "USB-SERIAL CH340"}])
    @patch("hardware.time.sleep")
    def test_missing_old_com_reconnects_to_single_arduino_without_resetting_scale(self, _sleep, _ports):
        previous_factor = self.hw.config["cuentasPorKg"]
        port = FakePort()
        with patch("serial.Serial", return_value=port):
            self.hw.connect()
        self.assertEqual(self.hw.config["puerto"], "COM3")
        self.assertEqual(self.hw.config["cuentasPorKg"], previous_factor)

    def test_upload_lock_prevents_polling_from_claiming_usb(self):
        lock = self.path.with_name("firmware-upload.json")
        lock.write_text(json.dumps({"expires": time.time() + 30}), encoding="utf-8")
        with patch("serial.Serial") as factory:
            with self.assertRaisesRegex(ValueError, "Actualizando"):
                self.hw.connect()
            factory.assert_not_called()

    def test_invalid_calibration_and_nan_are_rejected(self):
        for value in (0, -1, float("nan"), float("inf"), True, None):
            with self.assertRaises(ValueError):
                positive(value, "test")
        with self.assertRaises(ValueError):
            self.hw.control({"comando": "calibrar_camaras", "sesion": "a", "largoCm": 100, "anchoCm": 1, "altoCm": 5, "alturaCamaraCm": 50})
    def test_ack_timeout_is_not_reported_as_success(self):
        port = FakePort()
        port.readline = lambda *_: b"ACK,wrong123\n"
        with patch.object(self.hw, "connect", return_value=port), patch("hardware.time.monotonic", side_effect=[0, 0, 3]):
            with self.assertRaisesRegex(ValueError, "confirmó"):
                self.hw.send(1, {"largoCm": 20, "anchoCm": 10, "altoCm": 5}, "motocicleta")
    @patch.object(Hardware, "ports", return_value=[{"puerto": "COM8", "nombre": "Arduino Uno"}])
    @patch("hardware.time.sleep")
    def test_serial_stays_open_and_packet_fits_uno_rx_buffer(self, _sleep, _ports):
        port = FakePort()
        with patch("serial.Serial", return_value=port) as factory:
            self.hw.connect()
            self.hw.connect()
            self.assertEqual(factory.call_count, 1)
            self.assertEqual(len(self.hw.samples()), 15)
            self.hw.send(9999.999, dict(largoCm=9999.999, anchoCm=9999.999, altoCm=9999.999), "motocicleta")
            self.assertLessEqual(len(port.writes[-1]), 63)


if __name__ == "__main__":
    unittest.main()
