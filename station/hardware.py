"""Persistent USB station. No generated weights or dimensions in real mode."""
import copy
import json
import math
import os
import statistics
import threading
import time
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

CONFIG_PATH = Path(os.environ.get("STATION_CONFIG", Path(__file__).with_name("config.local.json")))


def positive(value, label, maximum=10000):
    if isinstance(value, bool):
        raise ValueError(label + " inválido")
    try:
        value = float(value)
    except (TypeError, ValueError):
        raise ValueError(label + " inválido")
    if not math.isfinite(value) or not 0 < value <= maximum:
        raise ValueError(label + " fuera de rango")
    return value


def vertical_px(frame):
    points = frame["puntos"]
    edges = [(points[(i + 1) % 4][0] - points[i][0],
              points[(i + 1) % 4][1] - points[i][1]) for i in range(4)]
    # Opposite edges of OpenCV's rotated rectangle; works for tall boxes too.
    pair = max((0, 1), key=lambda i: abs(edges[i][1]) / max(math.hypot(*edges[i]), 1))
    dx, dy = edges[pair]
    if abs(dy) < abs(dx) * 2:
        raise ValueError("Alinea la cámara lateral horizontalmente y la caja con la plataforma")
    return math.hypot(dx, dy)


def dimensions(top, side, calibration):
    for role, frame in (("superior", top), ("lateral", side)):
        expected = calibration[role]
        if frame["deviceId"] != expected["deviceId"] or [frame["anchoImagen"], frame["altoImagen"]] != expected["resolucion"]:
            raise ValueError("Cambió la cámara o su resolución: vuelve a calibrar")
    height = vertical_px(side) / calibration["lateral"]["pxPorCm"]
    distance = calibration["alturaCamaraCm"]
    if not 0 < height < distance * 0.8:
        raise ValueError("Altura fuera del rango calibrado")
    # Pinhole correction: top face moves closer as the package gets taller.
    factor = (distance - height) / (distance - calibration["altoReferenciaCm"])
    top_cal = calibration["superior"]
    # Isotropic scale avoids axes swapping when the box rotates.
    length = top["ladoMayorPx"] / top_cal["pxPorCm"] * factor
    width = top["ladoMenorPx"] / top_cal["pxPorCm"] * factor
    return {"largoCm": round(length, 1), "anchoCm": round(width, 1), "altoCm": round(height, 1)}


class Hardware:
    def __init__(self, path=CONFIG_PATH):
        self.path = Path(path)
        self.lock = threading.RLock()
        self.serial_lock = threading.RLock()
        self.port = None
        self.frames = {}
        self.recommendation = None
        self.config = {"puerto": "", "tara": None, "cuentasPorKg": None, "camaras": None}
        if self.path.exists():
            self.config.update(json.loads(self.path.read_text(encoding="utf-8-sig")))

    def save(self):
        # Keep a recoverable record; a Windows COM renumber is not calibration.
        if self.config.get("tara") is not None and self.config.get("cuentasPorKg") is not None:
            self.config["calibracionBasculaGuardada"] = {
                "tara": self.config["tara"], "cuentasPorKg": self.config["cuentasPorKg"],
                "guardadaEn": datetime.now(timezone.utc).isoformat(),
            }
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix(".tmp")
        temporary.write_text(json.dumps(self.config, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temporary, self.path)

    @staticmethod
    def ports():
        from serial.tools import list_ports
        return [{"puerto": p.device, "nombre": p.description} for p in list_ports.comports()]

    def status(self, session=None):
        with self.lock:
            return {"modo": "real", "puertos": self.ports(), "puerto": self.config["puerto"],
                    "conectado": bool(self.port and self.port.is_open),
                    "camarasEnVivo": [
                        {"vista": role, "detectado": f[1]["detectado"],
                         "haceSegundos": round(time.monotonic()-f[0], 1),
                         "resolucion": [f[1]["anchoImagen"], f[1]["altoImagen"]],
                         "metodo": f[1].get("metodo"),
                         "ladosPx": [f[1].get("ladoMayorPx"), f[1].get("ladoMenorPx")]}
                        for (user, role), f in self.frames.items()
                        if user == session and time.monotonic()-f[0] < 20
                    ],
                    "taraLista": self.config["tara"] is not None,
                    "basculaCalibrada": self.config["cuentasPorKg"] is not None,
                    "camarasCalibradas": self.config["camaras"] is not None,
                    "mensaje": "Sin valores simulados. Calibra la báscula y ambas cámaras."}

    def connect(self):
        import serial
        maintenance = self.path.with_name("firmware-upload.json")
        if maintenance.exists():
            try:
                until = float(json.loads(maintenance.read_text(encoding="utf-8"))["expires"])
            except (OSError, ValueError, KeyError, TypeError):
                until = 0
            if time.time() < until:
                self.close()
                raise ValueError("Actualizando la pantalla del Arduino. La lectura se reanudará en unos segundos")
        available = self.ports()
        selected = self.config["puerto"]
        if not selected or selected not in [p["puerto"] for p in available]:
            candidates = [p for p in available if any(s in p["nombre"].lower() for s in ("arduino", "ch340", "usb serial", "usb-serial"))]
            if len(candidates) != 1:
                raise ValueError("Selecciona el puerto COM del Arduino en Configurar estación")
            selected = candidates[0]["puerto"]
            with self.lock:
                self.config["puerto"] = selected
                self.save()
        if selected not in [p["puerto"] for p in available]:
            raise ValueError("Arduino desconectado: no se encuentra " + selected)
        if not self.port or not self.port.is_open:
            try:
                self.port = serial.Serial(selected, 115200, timeout=0.15, write_timeout=1)
                time.sleep(2.2)  # Uno resets once on open, not on every measurement.
                self.port.reset_input_buffer()
                self.port.write(b"HELLO\n")
                end = time.monotonic() + 2
                while time.monotonic() < end:
                    if self.port.readline(160).decode("ascii", errors="ignore").strip() == "RUMBO,1":
                        return self.port
                self.close()
                raise ValueError("El Arduino no responde con el firmware RumboStation")
            except serial.SerialException as exc:
                self.close()
                raise ValueError("No se puede abrir " + selected + ". Cierra el Monitor Serial y revisa el cable USB.") from exc
        return self.port

    def close(self):
        if self.port:
            self.port.close()
        self.port = None

    def samples(self):
        # Caller holds serial_lock. No concurrent reader can steal an ACK/sample.
        port = self.connect()
        port.reset_input_buffer()
        samples = []
        end = time.monotonic() + 2.8
        try:
            while time.monotonic() < end and len(samples) < 15:
                fields = port.readline(160).decode("ascii", errors="ignore").strip().split(",")
                if len(fields) == 3 and fields[0] == "RAW" and fields[1] == "1":
                    raw = int(fields[2])
                    if -8388608 < raw < 8388607:
                        samples.append(raw)
            if len(samples) < 10:
                raise ValueError("No llegan lecturas del HX711. Revisa DT=D10, SCK=D11 y alimentación")
            return samples
        except (OSError, ValueError):
            self.close()
            raise

    def send(self, weight, dims, medium, pending=False):
        allowed = {"motocicleta", "bicicleta", "camioneta", "dron", "camion", "automovil"}
        medium = "PENDIENTE" if pending else (medium if medium in allowed else "SIN_OPCION")
        sequence = uuid4().hex[:8]
        values = [weight, dims["largoCm"], dims["anchoCm"], dims["altoCm"]]
        if not all(math.isfinite(v) and 0 <= v < 10000 for v in values):
            raise ValueError("Datos de pantalla inválidos")
        message = "SHOW," + sequence + "," + ",".join(f"{v:.3f}" for v in values) + "," + medium
        label = medium.upper().replace("_", " ")
        lines = ["PENDIENTE DE IA" if pending else ("RECOMENDADO:" if medium != "SIN_OPCION" else "REVISAR ENVIO"), label]
        return self.exchange(message, lines)

    def send_weight(self, weight, stable):
        if not math.isfinite(weight) or abs(weight) >= 10000:
            raise ValueError("Peso de pantalla inválido")
        sequence = uuid4().hex[:8]
        message = f"WEIGHT,{sequence},{weight:.3f},{int(stable)}"
        return self.exchange(message, [f"{weight:.3f} kg", "ESTABLE" if stable else "ESTABILIZANDO"])

    def exchange(self, message, lines):
        sequence = message.split(",")[1]
        port = self.connect()
        try:
            port.write((message + "\n").encode("ascii"))
            port.flush()
            end = time.monotonic() + 2
            while time.monotonic() < end:
                if port.readline(160).decode("ascii", errors="ignore").strip() == "ACK," + sequence:
                    return {"simulado": False, "confirmado": True, "mensajeSerial": message, "lineas": lines}
            raise ValueError("La pantalla no confirmó la recepción; vuelve a cargar el firmware actualizado del Arduino")
        except (OSError, ValueError):
            self.close()
            raise

    def display_reading(self, weight, stable, dims=None):
        # A late/parallel measurement must not erase a confirmed quote for the
        # same package. This state belongs only to the physical display; partial
        # API readings still contain no invented camera measurements.
        previous = self.recommendation
        if previous:
            quoted = previous["medicion"]
            same_weight = stable and weight > 0 and abs(weight - quoted["pesoKg"]) <= max(0.01, quoted["pesoKg"] * 0.02)
            same_dims = dims is None or all(
                abs(dims[key] - quoted[key]) <= max(0.6, quoted[key] * 0.05)
                for key in ("largoCm", "anchoCm", "altoCm")
            )
            if same_weight and same_dims and time.monotonic() - previous["created"] < 900:
                return self.send(weight, dims if dims is not None else quoted, previous["medio"])
            self.recommendation = None
        if dims is not None:
            return self.send(weight, dims, None, pending=True)
        return self.send_weight(weight, stable)

    def frame(self, request):
        from camera_analysis import analyze_frame
        role = request.get("vista")
        if role not in ("superior", "lateral"):
            raise ValueError("Vista de cámara inválida")
        device = request.get("deviceId")
        if not isinstance(device, str) or not 0 < len(device) <= 300:
            raise ValueError("Identificador de cámara inválido")
        result = analyze_frame(request.get("imagen"))
        result["deviceId"] = device
        with self.lock:
            now = time.monotonic()
            self.frames = {key: value for key, value in self.frames.items() if now - value[0] < 20}
            if len(self.frames) > 100:
                self.frames.clear()
            # Replace on failed detection too: never reuse a previous box.
            self.frames[(request["sesion"], role)] = (now, copy.deepcopy(result))
        return result

    def pair(self, session):
        with self.lock:
            now = time.monotonic()
            pair = [self.frames.get((session, role)) for role in ("superior", "lateral")]
            if any(not f or now - f[0] > 6 or not f[1]["detectado"] for f in pair):
                raise ValueError("Ambas cámaras deben detectar la caja en vivo (sin taparlas)")
            if abs(pair[0][0] - pair[1][0]) > 3.5:
                raise ValueError("Espera cuadros actualizados de ambas cámaras")
            top, side = [copy.deepcopy(f[1]) for f in pair]
            if top["deviceId"] == side["deviceId"]:
                raise ValueError("Selecciona dos cámaras diferentes")
            return top, side

    def control(self, request):
        command = request.get("comando")
        if command == "estado":
            return self.status(request.get("sesion"))
        if command == "puerto":
            selected = request.get("puerto")
            if selected not in [p["puerto"] for p in self.ports()]:
                raise ValueError("Selecciona un puerto COM disponible")
            with self.serial_lock, self.lock:
                if selected != self.config["puerto"]:
                    self.close()
                    # Same physical station may get another COM after reconnect.
                    # Recalibration remains explicit if the weighing hardware changes.
                    self.config["puerto"] = selected
                    self.recommendation = None
                    self.save()
            return self.status(request.get("sesion"))
        if command in ("tara", "calibrar_peso"):
            with self.serial_lock:
                samples = self.samples()
                raw = statistics.median(samples)
                with self.lock:
                    if command == "tara":
                        factor = self.config.get("cuentasPorKg")
                        if factor and (max(samples) - min(samples)) / abs(factor) > 0.02:
                            raise ValueError("La báscula se mueve: deja la plataforma vacía y quieta antes de hacer la tara")
                        self.config["tara"] = raw
                    else:
                        mass = positive(request.get("masaKg"), "Masa conocida (kg)", 10)
                        if self.config["tara"] is None:
                            raise ValueError("Primero realiza la tara con la plataforma vacía")
                        factor = (raw - self.config["tara"]) / mass
                        if abs(factor) < 100:
                            raise ValueError("La masa no produjo señal suficiente; revisa el montaje y la tara")
                        if (max(samples) - min(samples)) / abs(factor) > 0.02:
                            raise ValueError("La báscula se mueve: espera a que se estabilice")
                        self.config["cuentasPorKg"] = factor
                    self.recommendation = None
                    self.save()
            return self.status(request.get("sesion"))
        if command == "calibrar_camaras":
            length = positive(request.get("largoCm"), "Largo", 100)
            width = positive(request.get("anchoCm"), "Ancho", 100)
            height = positive(request.get("altoCm"), "Alto", 100)
            distance = positive(request.get("alturaCamaraCm"), "Altura de la lente superior", 200)
            if height >= distance * 0.8:
                raise ValueError("La lente superior debe quedar bastante por encima de la caja")
            top, side = self.pair(request["sesion"])
            px_a = top["ladoMayorPx"] / max(length, width)
            px_b = top["ladoMenorPx"] / min(length, width)
            if abs(px_a - px_b) / max(px_a, px_b) > 0.12:
                raise ValueError("El contorno superior no coincide con la caja. Centra la caja y coloca la cámara perpendicular")
            calibration = {"alturaCamaraCm": distance, "altoReferenciaCm": height,
                           "superior": {"pxPorCm": (px_a + px_b) / 2, "deviceId": top["deviceId"],
                                        "resolucion": [top["anchoImagen"], top["altoImagen"]]},
                           "lateral": {"pxPorCm": vertical_px(side) / height, "deviceId": side["deviceId"],
                                       "resolucion": [side["anchoImagen"], side["altoImagen"]]}}
            with self.lock:
                self.config["camaras"] = calibration
                self.recommendation = None
                self.save()
            return self.status(request.get("sesion"))
        raise ValueError("Comando de estación inválido")

    def measure(self, request):
        with self.serial_lock:
            with self.lock:
                config = copy.deepcopy(self.config)
            if config["tara"] is None or config["cuentasPorKg"] is None:
                raise ValueError("Calibra la báscula: tara vacía y después una masa conocida")
            samples = self.samples()
            weights = [(v - config["tara"]) / config["cuentasPorKg"] for v in samples]
            weight = round(statistics.median(weights), 3)
            if weight == 0:
                weight = 0.0  # Avoid showing -0.000 kg after tare.
            stable = max(weights) - min(weights) <= 0.02
            if weight > 10:
                raise ValueError("La carga supera el límite de 10 kg")
            base = {
                "id": str(uuid4()), "capturadaEn": datetime.now(timezone.utc).isoformat(),
                "simulado": False, "escenario": "hardware", "pesoKg": weight, "estable": stable,
                "completa": False, "dispositivos": ["Arduino USB · HX711 real"],
                "lecturas": {"adc": samples, "tara": config["tara"], "cuentasPorKg": config["cuentasPorKg"]},
                "mensajeSerial": f"PESO,{weight:.3f},{'ESTABLE' if stable else 'INESTABLE'}",
            }
            try:
                if not stable:
                    raise ValueError("Peso recibido; espera a que la báscula se estabilice")
                if weight < -0.02:
                    raise ValueError("Peso negativo: comprueba que la plataforma esté vacía y realiza la tara; después verifica con una masa conocida")
                if weight <= 0:
                    raise ValueError("Báscula conectada. Coloca el paquete sobre la plataforma")
                if config["camaras"] is None:
                    raise ValueError("Peso recibido. Falta calibrar las cámaras para obtener las medidas")
                top, side = self.pair(request["sesion"])
                dims = dimensions(top, side, config["camaras"])
                if any(v <= 0 for v in dims.values()):
                    raise ValueError("Dimensiones insuficientes; revisa las cámaras")
            except ValueError as exc:
                base["estadoMedidas"] = str(exc)
                try:
                    base["pantalla"] = self.display_reading(weight, stable)
                    base["errorPantalla"] = None
                except (ValueError, OSError) as display_error:
                    base["pantalla"] = None
                    base["errorPantalla"] = str(display_error)
                return base
            result = {"id": str(uuid4()), "capturadaEn": datetime.now(timezone.utc).isoformat(),
                      "simulado": False, "escenario": "hardware", "pesoKg": weight, **dims,
                      "volumenL": round(math.prod(dims.values()) / 1000, 3),
                      "volumenCm3": round(math.prod(dims.values()), 1), "estable": stable,
                      "dispositivos": ["Arduino USB · HX711 real", "Cámara superior real", "Cámara lateral real"],
                      "lecturas": {"adc": samples, "tara": config["tara"], "cuentasPorKg": config["cuentasPorKg"],
                                   "superior": {"largoPx": top["ladoMayorPx"], "anchoPx": top["ladoMenorPx"]},
                                   "lateral": {"altoPx": vertical_px(side)}, "calibracion": config["camaras"]},
                      "mensajeSerial": f"PESO,{weight:.3f},ESTABLE",
                      "advertencia": "Medición aproximada: cámaras fijas, caja centrada y cara lateral en la misma posición que al calibrar"}
            try:
                # Receive measurements now; transport is set only by the quote.
                result["pantalla"] = self.display_reading(weight, stable, dims)
                result["errorPantalla"] = None
            except (ValueError, OSError) as exc:
                result["pantalla"] = None
                result["errorPantalla"] = str(exc)
            return result

    def display(self, request):
        m = request["medicion"]
        with self.serial_lock:
            # Keep it only after the Arduino confirms reception. A failed quote
            # display must never be reported as a newly confirmed recommendation.
            result = self.send(m["pesoKg"], m, request.get("medio"))
            self.recommendation = {"medicion": copy.deepcopy(m), "medio": request.get("medio"),
                                   "created": time.monotonic()}
            return result
