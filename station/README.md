# Estación física Rumbo: Uno + HX711 + dos cámaras + MCUFRIEND

El modo predeterminado es **real**. No usa perfiles para inventar el peso o los centímetros. Si falta hardware, calibración o un contorno reciente, muestra el error y bloquea la cotización desde la estación.

## Pruebas manuales del transporte

Los cuatro campos de Paquete son editables. Al modificar uno se activa Prueba manual: se pausa la aplicación automática de lecturas para que los sensores no sobrescriban tus números. Completa peso y tres medidas, ruta y destinatario; Cotizar con IA usa esos valores y envía el resultado con el vehículo a la pantalla. No necesitas calibrar cámaras para esta prueba. Volver a sensores restaura la recepción automática. Las medidas manuales se identifican como tales en la respuesta del gateway y se validan con los mismos límites del formulario; no se presentan como medidas del hardware.

## Pantalla en vivo

Cada lectura de peso también se envía al Arduino, aunque falten las cámaras. Se actualiza aproximadamente cada 2 segundos (15 muestras a 10 Hz más 0.5 s entre ciclos), según la velocidad del hardware. El TFT muestra peso, estado y guiones para medidas/volumen pendientes. Cuando hay medidas válidas, se envían y muestran antes de cotizar. Solo el vehículo depende de Cotizar con IA. Se requiere cargar el firmware actualizado: añade el comando WEIGHT. No cambia el cableado D10/D11.

## Recepción independiente del peso

El peso se actualiza aunque todavía no estén calibradas las cámaras o no detecten la caja. Solo requiere tara y calibración de la báscula. La plataforma vacía puede mostrar 0 kg; un peso inestable se muestra con ese estado. Las medidas y el volumen quedan pendientes y no se permite cotizar hasta tener una medición completa. Nunca se completan con datos simulados.

## Primera puesta en marcha

Trabajar en **C:\Users\alexl\Music\ProyectoTopicosWebYMovil**, la copia con la integración de cámaras existente.

1. Abrir **station/arduino/RumboStation/RumboStation.ino** en Arduino IDE. Abrir el archivo dentro de su carpeta completa: la subcarpeta **src** es necesaria.
2. Elegir **Arduino Uno** y su puerto. Tener instalada **Adafruit GFX Library** con sus dependencias. MCUFRIEND se incluye localmente en el sketch, adaptada al cableado confirmado. **No reemplazar** su include por la librería global.
3. Cargar el programa y cerrar Monitor Serial / Serial Plotter. Python debe ser el único que abra ese COM.
4. Desde la raíz, instalar las dependencias (una vez):

   ~~~powershell
   python -m pip install -r station/requirements.txt
   ~~~

5. Con Docker Desktop iniciado, conservar el arranque habitual:

   ~~~powershell
   npm run infra:up
   npm run dev
   ~~~

   No ejecutar seed ni restablecer datos para usar los sensores. Si el sistema ya corre, detener su instancia con Ctrl+C y reiniciar para cargar el nuevo agente.
6. Abrir el cliente en http://localhost:5173, Nuevo envío → elegir ruta → Paquete.
7. Elegir las dos cámaras en **Cámaras y estado de medición**. Aceptar el permiso del navegador. Usar localhost/HTTPS y dos puertos USB capaces de soportar las cámaras simultáneamente.
8. Abrir **Configurar estación y calibración**. Actualizar puertos y seleccionar el COM del Uno.
9. Con la plataforma vacía y quieta, pulsar **Hacer tara**.
10. Colocar una masa cuyo peso se conozca realmente. Escribir el valor en **kg** (500 g = 0.500 kg) y pulsar **Calibrar peso**. No confundir capacidad 10 kg con factor de calibración. Volver a tarar si cambia la plataforma.
11. Fijar las cámaras en la estructura. Colocar una caja de dimensiones conocidas y esperar contorno correcto en ambas vistas. Introducir largo, ancho, alto reales y distancia vertical de la **lente superior a la superficie de pesaje**, no al suelo. Pulsar **Calibrar cámaras**.
12. Validar con otra caja y otra masa conocidas. Después colocar el paquete, sin tocar la plataforma. El formulario recibe automáticamente peso, medidas y volumen; el Arduino recibe esos mismos datos.
13. Pulsar **Cotizar con IA**. El transporte procede del cotizador real de Rumbo, sujeto a peso, dimensiones y ruta. Python lo envía al Uno y exige una confirmación con identificador. El perfil “chica” ya no determina el transporte en modo real.

**Comprobación USB:** se detectó el Arduino CH340 en COM3, respondió RUMBO,1 y envió lecturas RAW del HX711. Aún es necesaria la tara con plataforma vacía y la calibración con una masa conocida para convertir ADC a kg.

## Cableado que usa este firmware

Actualizado al montaje confirmado: HX711 en D10/D11 y alimentado a 5 V. Rehacer tara y calibración con esa alimentación. Sin microSD: D10 y D11 quedan dedicados al HX711.

- Uno R3 / ATmega328P.
- TFT paralela MCUFRIEND 3.5”: datos D2–D9, control A0–A3, LCD_RST conectado a RESET del Uno. Alimentación y masa según el módulo ya montado.
- LCD_RST no debe quedar también conectado a A4; llevarlo a RESET debe dejar A4 físicamente separado de la pantalla.
- HX711: DT → D10; SCK → D11; VCC → 5 V; GND común. Tara y calibración con esa misma alimentación.
- Celda de cuatro hilos → E+, E−, A+, A− del HX711 según funciones del fabricante; no asumir que los colores son universales.
- D0 y D1 libres para USB serial a 115200 baudios.
- Sin microSD y sin funciones táctiles. No conectar una pantalla SPI usando este esquema.

**A4 y el reset:** MCUFRIEND configura A4 como LCD reset por defecto y los argumentos del constructor no cambian ese cableado interno. Aunque LCD_RST se lleve físicamente a RESET, la librería global podría seguir conmutando A4 aunque actualmente DT ya está en D10. Por eso el sketch incluye una copia local del controlador cuya operación de reset de pantalla es nula solo para ATmega328P. El reset físico de la pantalla ocurre junto con el reset del Uno. No se modificó la librería instalada.

Si la pantalla muestra blanco, comprobar su controlador: el sketch intenta readID(). Para shields de solo escritura sin ID legible, el fallback es 0x9486; ajustar TFT_ID_OVERRIDE al ID confirmado de tu pantalla si es diferente. No probar IDs al azar si el programa de ejemplo del fabricante ya indica uno.

## Quién calcula y qué se envía

1. Arduino adquiere la señal cruda del HX711 y la manda por USB a Python.
2. Python aplica tara y calibración y calcula centímetros con las dos cámaras.
3. El gateway conserva esa medición y la muestra en el formulario.
4. Al pulsar Cotizar con IA, Rumbo envía peso, dimensiones y ruta al servicio de despacho, que consulta su proveedor de IA.
5. El gateway toma sugerencia.medio de esa respuesta y comprueba que sea factible.
6. Python envía en el mismo paquete USB peso, largo, ancho, alto y ese medio.
7. El Arduino recibe los datos, muestra los valores, calcula el volumen para presentarlo y dibuja el vehículo recibido.

El Uno no elige el transporte. La selección tampoco se fija por el perfil de simulación. El programa de prueba del usuario (prueba.ino) se usó como referencia de inicialización: readID, respaldo 0x9486 y setRotation(1); no se reemplazó ese archivo.

## Qué aparece en la pantalla

- Peso recibido en kg.
- Largo × ancho × alto en cm.
- Volumen en **cm³**, calculado como largo × ancho × alto.
- Medio recomendado por el cotizador.
- Vehículo dibujado con primitivas de Adafruit GFX, sin imágenes ni microSD. Moto/bicicleta para esos medios, vehículo para transporte terrestre y símbolo para dron.
- Animación sobre una carretera en la parte inferior. **Es ilustrativa; no es GPS ni seguimiento real.** Esta versión no dibuja un mapa de calles.

Antes de cotizar se muestran los datos recibidos con PENDIENTE DE IA; no se inventa una recomendación. ACK confirma que el Arduino aceptó los datos, no verifica físicamente los píxeles del TFT.

## Calibración de cámaras y límites

Se conserva el video en vivo del navegador; Python recibe cuadros JPEG reducidos a un máximo de 640×480. Solo Python/OpenCV calcula los contornos. No se almacenan imágenes ni se envían a IA.

La calibración con una caja es una **aproximación para esta maqueta**, no una calibración óptica completa:
- Superior perpendicular, caja centrada; evitar gran angular y esquinas del encuadre.
- Lateral nivelada y perpendicular a la cara observada. Marcar en la plataforma la línea donde debe quedar esa cara y usarla en cada medición.
- Calibrar cada cámara por separado a partir de sus píxeles reales y las dimensiones de referencia.
- La altura lateral usa la arista vertical del contorno, no asume que el lado más corto es siempre la altura.
- La superior corrige la escala al cambiar la altura usando el modelo pinhole y la distancia lente-plataforma.
- No se modelan aquí distorsión de lente ni cambio de profundidad de la cara lateral: mover esa cara hacia/desde la cámara altera la escala. Para libertad de colocación y precisión mayor se requiere calibración intrínseca/extrínseca y reconstrucción geométrica adicionales.
- Recalibrar si se mueve una cámara, la plataforma o cambia la resolución. Cambiar el deviceId también invalida la calibración. Si el navegador renueva los identificadores, calibrar otra vez.
- El detector encuentra candidatos rectangulares: revisar visualmente que rodeen el paquete, no el fondo. Fondo mate uniforme y contrastante, iluminación difusa, sin reflejos.
- El sistema no estima una tolerancia certificada. Medir varias cajas de tamaños y alturas diferentes y comparar con regla antes de la demostración.

## Flujo y archivos

- **agent.py --serve**: proceso persistente, JSON por líneas a través de stdin/stdout; el gateway lo inicia automáticamente. No se abre otro puerto HTTP.
- **hardware.py**: dueño del COM, tara, factor de calibración, mediana de 15 muestras (mínimo 10), estabilidad de 20 g de rango, límite de software 10 kg netos (la capacidad física de la celda incluye el peso de la plataforma), rechazo de cuadros vencidos y conversión a centímetros.
- **camera_analysis.py**: detector OpenCV existente.
- **config.local.json**: puerto y calibración persistentes, excluido de Git; se crea al configurar. No editar mientras el proceso esté abierto.
- **RumboStation.ino**: adquisición ADC, parser serial acotado, pantalla y animación.
- **StationSetup.tsx**: configuración desde el formulario.
- **stationPython.ts**: comunicación con el agente, identificadores de respuesta, límite de concurrencia y timeout; conserva el COM entre lecturas.
- **stationRoutes.ts**: sesiones de cliente obligatorias; las cotizaciones usan medidas guardadas por el servidor, no medidas alteradas por el navegador.

Las vistas se relacionan por usuario, cámara y resolución. Ambas deben detectar el paquete en los últimos 6 segundos, con diferencia máxima 3.5 s entre cuadros. Las mediciones para cotizar vencen a los 15 s y una recalibración las invalida. Operar una sola estación física y un formulario a la vez.

Si falla la pantalla, una medición/cotización válida conserva su resultado y muestra el error; nunca afirma confirmación si no llega el ACK. Al desconectar el Uno se intenta reconectar en el siguiente ciclo. Abrir el COM puede reiniciar el Uno una vez, no en cada medición.

Variables opcionales de .env (reiniciar gateway al cambiarlas):
- STATION_PYTHON: ruta al ejecutable de Python, si no está en PATH.
- STATION_MODE=simulated: habilita explícitamente la simulación anterior para pruebas sin hardware. Eliminarla o usar real al conectar el montaje.
- STATION_CONFIG: ruta local del archivo de calibración; por defecto station/config.local.json.

## Protocolo USB

- PC → Uno: HELLO + salto de línea.
- Uno → PC: RUMBO,1.
- Uno → PC periódicamente: RAW,1,<ADC entero con signo>.
- PC → Uno en cada lectura parcial: WEIGHT,<id de 8 caracteres>,<kg>,<estable: 0 o 1>.
- PC → Uno con medidas completas o cotización: SHOW,<id de 8 caracteres>,<kg>,<largo>,<ancho>,<alto>,<medio>.
- Uno → PC: ACK,<mismo id>.

PENDIENTE identifica una medición todavía sin cotización; SIN_OPCION identifica una cotización sin transporte factible.

Los paquetes SHOW caben en el búfer RX del Uno (hasta 62 bytes con los valores permitidos). El programa usa búfer fijo, sin JSON ni framebuffer completo en la SRAM del Uno.

## Verificación

~~~powershell
python -m unittest discover -s station -p 'test_*.py'
npm run typecheck -w services/apiGateway
npm run typecheck -w apps/web
npx vitest run services/apiGateway/tests/station.test.ts
~~~

La compilación Arduino se comprobó con arduino:avr:uno. Las pruebas de transporte usan un puerto controlado; no sustituyen ensayos físicos ni validan precisión metrológica.

Fuentes:
- https://github.com/prenticedavid/MCUFRIEND_kbv
- https://github.com/prenticedavid/MCUFRIEND_kbv/blob/master/utility/mcufriend_shield.h
- https://pyserial.readthedocs.io/en/latest/pyserial_api.html


## Detector para paquetes de cartón café

OpenCV prioriza una máscara HSV de tonos compatibles con cartón, probando varios umbrales de saturación para caras pálidas y oscuras. Una apertura 5×5 separa conexiones delgadas con soportes/cables y un cierre 7×7 rellena huecos pequeños. Los candidatos deben aproximarse a cuadriláteros convexos. Los de cartón pueden ocupar desde 0.6 % del cuadro para admitir caras laterales delgadas; se conserva el mínimo de 15 píxeles por lado. Se mantienen bordes, saturación general y bordes suaves como alternativas. La interfaz identifica cuándo se detectó por color.

Se verificó la captura lateral del usuario y variantes sintéticas de exposición y sombra parcial. Esto mejora la detección, pero no hace que cualquier objeto café sea un paquete: un soporte o fondo café rectangular también puede ser candidato. Usar fondo blanco/gris mate, cámara lateral nivelada, cara completa visible y cables fuera del área del paquete. La oscuridad extrema, reflejos y cambios fuertes de balance de blancos siguen pudiendo causar fallos. No se añaden medidas en centímetros sin calibración ni se conserva una detección anterior cuando desaparece el objeto.

Después de cambiar este detector, reiniciar el proceso npm run dev para recargar el agente Python. No hace falta cargar de nuevo el Arduino. Como cambió la extracción de contornos, recalibrar cámaras y verificar con otra caja conocida.

Referencia técnica: https://github.com/opencv/opencv/blob/4.x/samples/python/tutorial_code/imgProc/threshold_inRange/threshold_inRange.py


## Recuperación al reconectar USB

Cambiar de COM conserva tara, factor y calibración de cámaras. Si el COM anterior desaparece y hay un único Arduino/CH340 compatible, se actualiza el puerto automáticamente. Si hay varios, se exige selección. Cada guardado válido conserva una copia de los valores de la báscula en calibracionBasculaGuardada. Si cambia la celda o su montaje, realizar tara y calibración nuevamente. La reconexión por sí sola no pone el peso a cero ni permite deducir si hay un paquete colocado.


El estado de la estación incluye camarasEnVivo con antigüedad, resolución y detección de los cuadros del mismo usuario; no devuelve imágenes. La selección inicial prefiere GENERAL WEBCAM arriba y C170 al lado, conserva selecciones físicas guardadas y excluye cámaras virtuales de la elección automática.


## Pantalla 480 × 320 y muestras de presentación

El firmware conserva HX711 DT=D10, SCK=D11, VCC=5V, USB a 115200 baudios y el controlador MCUFRIEND local. Antes de cotizar muestra el panel de peso, medidas y volumen. Después de cotizar cambia a una vista completa: nombre del transporte en letras grandes, vehículo vectorial a escala 6 (tres veces mayor que el dibujo anterior), trazos gruesos y carretera animada. El vehículo permanece centrado y no sale de la pantalla. Una franja inferior conserva peso, medidas y volumen en vivo; solo se repintan los valores modificados. Al retirar o cambiar el paquete vuelve al panel de medición.

Límites de demostración configurados para esta maqueta (kg reales, sin multiplicar la lectura del sensor):

| Transporte | Peso máximo |
| --- | ---: |
| Dron | 0.150 kg |
| Bicicleta | 0.200 kg |
| Motocicleta | 0.500 kg |
| Camioneta | 10.000 kg |

Las rutas, la urgencia, la fragilidad, el volumen y las zonas permitidas siguen participando. El dron no entra al Centro Histórico. Por eso un paquete muy ligero puede usar moto si bicicleta/dron no son factibles. En una ruta urbana corta, probar 0.180, 0.401 y 0.557 kg para observar bicicleta, moto y camioneta. Son límites para la presentación, no capacidades comerciales de vehículos reales.

Los proveedores y los datos iniciales comparten `DEMO_WEIGHT_LIMITS_KG`. Los límites de la instalación activa se guardan en el catálogo de medios y se pueden editar desde Administración → Medios y tarifas. No ejecutar el seed para cambiar estos valores: el seed recrea los datos.

La recomendación confirmada se conserva en la TFT ante nuevas lecturas del mismo paquete; cambia al cotizar nuevamente, retirar/cambiar la carga, recalibrar o expirar el resultado. Si temporalmente faltan imágenes, la pantalla puede conservar las dimensiones de la última cotización, pero la API no las presenta como una nueva medición de cámara.

Para cargar el firmware, pausar el lector USB. El archivo local temporal `station/firmware-upload.json`, con `expires` en segundos Unix, impide que Python reabra el COM durante la carga y vence automáticamente. No cambia la calibración.


Al pasar del paso Paquete al paso Medio, el formulario mantiene activas las cámaras y el sondeo de peso. El resultado de la cotización conserva sus valores originales para no cobrar un paquete distinto. Las nuevas lecturas actualizan la TFT; si cambia la carga o las dimensiones más allá de la tolerancia de lectura, se deshabilita Confirmar y se pide volver a cotizar. El modo manual conserva los valores introducidos por el operador.
