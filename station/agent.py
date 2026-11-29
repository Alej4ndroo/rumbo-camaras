"""Estación USB real por defecto; STATION_MODE=simulated solo para pruebas.
El proceso persistente conserva el puerto COM, la calibración y contornos recientes.
"""
import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor
import random
import statistics
import sys
import time
from datetime import datetime, timezone
from uuid import uuid4

# Cambia este nombre para elegir el paquete recibido automáticamente.
ACTIVE_PROFILE = "chica"

PROFILES = {
    "sobre": (0.3, 30, 22, 2),
    "chica": (1.5, 25, 18, 10),
    "mediana": (6.0, 40, 30, 25),
    "grande": (9.0, 60, 45, 40),
}


class SimulatedScale:
    tare = 830000
    counts_per_kg = 42000

    def read(self, mass):
        samples = [round(self.tare + mass * self.counts_per_kg + random.uniform(-80, 80)) for _ in range(15)]
        weights = [(raw - self.tare) / self.counts_per_kg for raw in samples]
        return round(statistics.median(weights), 3), samples, max(weights) - min(weights) < 0.01


class SimulatedCameras:
    def measure(self, length, width, height):
        # Modelo pinhole ideal, caja alineada. No es calibración de hardware real.
        focal = 1200.0  # píxeles
        overhead_distance = 100.0  # cm desde plataforma
        side_distance = 120.0  # cm a la cara observada (conocido en simulación)
        side_height_px = round(height * focal / side_distance)
        measured_height = side_height_px * side_distance / focal
        top_depth = overhead_distance - measured_height
        length_px = round(length * focal / (overhead_distance - height))
        width_px = round(width * focal / (overhead_distance - height))
        return {
            "largoCm": round(length_px * top_depth / focal, 1),
            "anchoCm": round(width_px * top_depth / focal, 1),
            "altoCm": round(measured_height, 1),
        }, {
            "superior": {"largoPx": length_px, "anchoPx": width_px},
            "lateral": {"altoPx": side_height_px},
            "calibracion": {"focalPx": focal, "alturaCamaraCm": overhead_distance, "distanciaCaraLateralCm": side_distance},
        }


class SimulatedDisplay:
    def write(self, medium):
        names = {"motocicleta": "MOTOCICLETA", "bicicleta": "BICICLETA", "camioneta": "CAMIONETA", "dron": "DRON"}
        label = names.get(medium, medium.upper())[:16] if medium else "SIN OPCION"
        return {"simulado": True, "mensajeSerial": f"MEDIO,{medium or 'SIN_OPCION'}", "lineas": ["RECOMENDADO:" if medium else "REVISAR ENVIO", label], "confirmado": True}


def simulate(request):
    if request.get("accion") == "analizar_camara":
        from camera_analysis import analyze_frame
        return analyze_frame(request.get("imagen"))
    if request.get("accion") == "pantalla":
        return SimulatedDisplay().write(request.get("medio"))
    scenario = request.get("escenario", ACTIVE_PROFILE)
    if request.get("accion") != "medir" or scenario not in PROFILES:
        raise ValueError("Acción o escenario inválido")
    mass, length, width, height = PROFILES[scenario]
    weight, samples, stable = SimulatedScale().read(mass)
    dimensions, cameras = SimulatedCameras().measure(length, width, height)
    time.sleep(0.65)
    return {
        "id": str(uuid4()), "capturadaEn": datetime.now(timezone.utc).isoformat(),
        "simulado": True, "escenario": scenario,
        "pesoKg": weight, **dimensions,
        "volumenL": round(dimensions["largoCm"] * dimensions["anchoCm"] * dimensions["altoCm"] / 1000, 3),
        "estable": stable,
        "dispositivos": ["Arduino · COM simulado", "Cámara superior · USB simulado", "Cámara lateral · USB simulado"],
        "lecturas": {"adc": samples, "tara": SimulatedScale.tare, "cuentasPorKg": SimulatedScale.counts_per_kg, **cameras},
        "mensajeSerial": f"PESO,{weight:.3f},{'ESTABLE' if stable else 'INESTABLE'}",
    }


_hardware = None
_hardware_init = threading.Lock()

def handle(request):
    global _hardware
    if os.environ.get("STATION_MODE", "real") == "simulated":
        if request.get("accion") == "control":
            return {"modo": "simulated", "puertos": [], "mensaje": "Modo simulado habilitado explícitamente"}
        return simulate(request)
    with _hardware_init:
        if _hardware is None:
            from hardware import Hardware
            _hardware = Hardware()
    action = request.get("accion")
    if action == "analizar_camara":
        return _hardware.frame(request)
    if action == "control":
        return _hardware.control(request)
    if action == "medir":
        return _hardware.measure(request)
    if action == "pantalla":
        return _hardware.display(request)
    raise ValueError("Acción desconocida")


def serve():
    output_lock = threading.Lock()
    def execute(envelope):
        try:
            result = {"id": envelope["id"], "data": handle(envelope["request"])}
        except Exception as error:
            result = {"id": envelope.get("id"), "error": str(error)[:400]}
        with output_lock:
            print(json.dumps(result, ensure_ascii=True), flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for line in sys.stdin:
            if len(line) > 600000:
                break
            try:
                envelope = json.loads(line)
                pool.submit(execute, envelope)
            except (ValueError, TypeError):
                break
    if _hardware:
        _hardware.close()


if __name__ == "__main__":
    if "--serve" in sys.argv:
        serve()
    else:
        try:
            print(json.dumps(handle(json.load(sys.stdin)), ensure_ascii=True))
        except Exception as error:
            print(str(error), file=sys.stderr)
            sys.exit(1)
