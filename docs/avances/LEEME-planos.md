# Planos de la estación Rumbo

`planos-estacion-rumbo.pdf` contiene siete láminas imprimibles en A4 horizontal. Imprimir ajustando al papel; los dibujos no están a escala.

1. Arquitectura de la estación y alcance.
2. Celda de cuatro cables, HX711 y Arduino Uno R3.
3. LCD 16x2 I2C y USB de las dos cámaras y del Arduino.
4. Montaje de una celda tipo barra, base y plataforma.
5. Ubicación y calibración de dos cámaras.
6. Flujo de datos, propuesta de protocolo serial y recomendación física.
7. Materiales, puesta en marcha y referencias técnicas.

## Correspondencia de terminales

| Origen | Destino |
|---|---|
| Celda: excitación positiva | HX711 E+ |
| Celda: excitación negativa | HX711 E- |
| Celda: señal positiva | HX711 A+ |
| Celda: señal negativa | HX711 A- |
| HX711 VCC | Uno 5V |
| HX711 GND | Uno GND |
| HX711 DT o DOUT | Uno D2 |
| HX711 SCK o CLK | Uno D3 |
| LCD I2C VCC | Uno 5V |
| LCD I2C GND | Uno GND |
| LCD I2C SDA | Uno A4 / SDA |
| LCD I2C SCL | Uno A5 / SCL |
| USB del Arduino | PC |
| USB de cada cámara | PC |

Usar una distribución común de 5V y GND para HX711 y LCD. La pantalla de este plano es de 5 V y tiene adaptador I2C, no es un LCD de 16 pines sin adaptador. Los terminales físicos pueden cambiar de posición. Identificar funciones del sensor con su ficha; no adivinarlas por colores.

## Alcance

Diseño de referencia para Arduino Uno R3 de 5 V y una celda de puente completo tipo barra de cuatro cables. Falta confirmar modelos, capacidad, roscas y especificaciones de los componentes recibidos. Las cotas de estructura son propuestas y deben adaptarse al sensor, al campo de visión y a las pruebas de rigidez. Las cotas de perforación no se inventan: deben tomarse de la ficha o de la pieza real.

El paquete contiene planos, no firmware ni integración funcional. No se han realizado pruebas físicas. `generar_planos.py` permite editar y regenerar el PDF mediante Python y reportlab. Los archivos PNG son copias de las láminas del PDF para consulta o presentación.

El programa futuro de la PC procesará las dos cámaras, consultará a Rumbo con los datos de ruta y paquete y enviará el medio recomendado al Arduino. La pantalla será una salida física del sistema; una recomendación no equivale automáticamente a una asignación definitiva de repartidor.
