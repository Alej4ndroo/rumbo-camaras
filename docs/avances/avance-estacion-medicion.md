# Rumbo: estación física de pesaje y medición

## Objetivo

Incorporar peso y dimensiones reales de paquetes al cotizador de Rumbo mediante una estación física conectada a una computadora, y mostrar el medio de envío recomendado en una pantalla física de la estación.

## Avance reportado

- Celdas de carga y módulos HX711 recibidos.
- Arduino disponible.
- Diseño conceptual del montaje elaborado: ver `boceto-estacion-rumbo-v2.png`, con pantalla física de recomendación. La primera versión se conserva.
- Dos cámaras propuestas; adquisición y modelos aún por confirmar.

Este documento describe el diseño propuesto. No acredita todavía montaje, calibración, lecturas ni integración funcional.

## Funcionamiento previsto

1. Colocar una caja rectangular alineada sobre la plataforma.
2. Leer el peso con una celda de carga conectada al HX711 y al Arduino.
3. Transmitir las lecturas del Arduino a la computadora por USB serial.
4. Capturar la cara superior y una vista lateral con dos cámaras USB conectadas directamente a la computadora.
5. Procesar las imágenes en la computadora para estimar largo, ancho y altura.
6. Mostrar los resultados para confirmación y rellenar `pesoKg`, `largoCm`, `anchoCm` y `altoCm` en Rumbo.
7. Consultar la recomendación de transporte en Rumbo usando también origen, destino y urgencia introducidos en la aplicación. La asignación definitiva dependerá de las restricciones y de la flota disponible.
8. Devolver el resultado desde la PC al Arduino por el mismo enlace USB serial y mostrarlo en una pantalla LCD u OLED compatible. Si falta información o falla la consulta, mostrar un estado pendiente o de error, sin conservar una recomendación anterior como si fuera actual.

## Montaje propuesto

Una celda tipo barra compatible sostiene la plataforma: un extremo se fija a la base y el otro a la plataforma mediante separadores, siguiendo las instrucciones del sensor recibido. La zona central debe poder flexionar sin tocar otras piezas. No se propone conectar varias celdas en paralelo; el montaje final depende del modelo y capacidad recibidos.

Los soportes de cámaras se fijan a la base estacionaria. La plataforma no debe descansar sobre patas adicionales ni tocar el soporte, pues parte del peso dejaría de pasar por la celda. El recuadro lateral del boceto explica el principio de montaje; la ilustración general no es un plano de fabricación ni de cableado.

La cámara superior observa largo y ancho; la lateral observa altura. Se requiere calibrar distorsión, posición y escala de ambas cámaras, y compensar la perspectiva según la altura y ubicación de la caja. Un tablero colocado únicamente en la base no proporciona por sí solo una escala correcta para todas las caras y alturas. Las cajas se medirán inicialmente en posiciones guiadas.

## Pendientes inmediatos

- Identificar modelo y capacidad de la celda, y modelo de Arduino.
- Construir base, plataforma y soportes; disponer de tornillos, separadores y cableado.
- Programar tara, lectura estable y calibración con una masa de referencia.
- Instalar dos cámaras y verificar su funcionamiento simultáneo en la PC.
- Calibrar el sistema visual y comparar resultados con una regla.
- Integrar la recepción de mediciones con el formulario existente de Rumbo.
- Seleccionar una pantalla compatible con el Arduino y programar la recepción y visualización del medio recomendado. Es una salida adicional al circuito de pesaje, no una función del HX711.

## Explicación breve para la presentación

El avance consiste en la adquisición de los sensores de peso y la definición del diseño de una estación de recepción de paquetes. El Arduino enviará el peso real por USB y dos cámaras permitirán estimar las dimensiones sin girar la caja. La computadora procesará las imágenes y transferirá las medidas al cotizador de Rumbo. Rumbo calculará una recomendación de transporte considerando también los datos del envío y devolverá el resultado al Arduino para mostrarlo en una pantalla física. La siguiente etapa es construir y calibrar el prototipo antes de validar su integración.

## Sobre el boceto

Ilustración conceptual generada con la herramienta integrada de generación de imágenes. Consigna: boceto de diseño industrial de una estación Rumbo con celda tipo barra, HX711, Arduino, dos cámaras USB, computadora, flujo de datos y detalle del montaje mecánico; rotulado en español como prototipo propuesto.
