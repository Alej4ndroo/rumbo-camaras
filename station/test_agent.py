import unittest
from unittest.mock import patch
from agent import PROFILES, SimulatedCameras, SimulatedScale, handle


@patch.dict("os.environ", {"STATION_MODE": "simulated"})
class StationTests(unittest.TestCase):
    def test_noise_does_not_break_stability_or_weight(self):
        for mass, *_ in PROFILES.values():
            for _ in range(20):
                weight, samples, stable = SimulatedScale().read(mass)
                self.assertTrue(stable)
                self.assertLess(abs(weight - mass), 0.003)
                self.assertEqual(len(samples), 15)

    def test_perspective_correction_across_heights(self):
        camera = SimulatedCameras()
        for height in [2, 10, 25, 40]:
            dimensions, raw = camera.measure(30, 20, height)
            self.assertAlmostEqual(dimensions['largoCm'], 30, delta=0.1)
            self.assertAlmostEqual(dimensions['anchoCm'], 20, delta=0.1)
            self.assertAlmostEqual(dimensions['altoCm'], height, delta=0.1)
            self.assertGreater(raw['superior']['largoPx'], 0)

    @patch('agent.time.sleep')
    def test_capture_has_its_own_identity_and_calculated_volume(self, _sleep):
        a = handle({'accion': 'medir', 'escenario': 'mediana'})
        b = handle({'accion': 'medir', 'escenario': 'mediana'})
        self.assertNotEqual(a['id'], b['id'])
        self.assertEqual(a['volumenL'], 30)
        self.assertTrue(a['simulado'])

    def test_display_does_not_invent_recommendation(self):
        self.assertEqual(handle({'accion': 'pantalla', 'medio': 'dron'})['lineas'][1], 'DRON')
        self.assertEqual(handle({'accion': 'pantalla', 'medio': None})['lineas'], ['REVISAR ENVIO', 'SIN OPCION'])
        with self.assertRaises(ValueError):
            handle({'accion': 'medir', 'escenario': 'desconocido'})


if __name__ == '__main__':
    unittest.main()
