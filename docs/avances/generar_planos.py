"""Planos conceptuales vectoriales de Rumbo. Ejecutar con Python y reportlab."""
from pathlib import Path
import math
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.platypus import Paragraph, Table, TableStyle
from reportlab.lib.styles import ParagraphStyle

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'planos-estacion-rumbo.pdf'
W,H = 842,595
INK='#163442'; TEAL='#087F8C'; LIGHT='#EAF4F5'; GRAY='#647782'; RED='#BD3548'; BLUE='#2468AE'; GREEN='#23825A'
c=canvas.Canvas(str(OUT), pagesize=(W,H))
c.setTitle('Rumbo - Planos de conexiones y montaje del prototipo')
c.setAuthor('Proyecto Rumbo')
style=ParagraphStyle('body',fontName='Helvetica',fontSize=10,leading=14,textColor=HexColor(INK))

def txt(x,y,s,size=11,color=INK,bold=False):
    c.setFillColor(HexColor(color)); c.setFont('Helvetica-Bold' if bold else 'Helvetica',size); c.drawString(x,H-y,s)
def line(x1,y1,x2,y2,color=INK,width=1,dash=None):
    c.setStrokeColor(HexColor(color)); c.setLineWidth(width); c.setDash(dash or []); c.line(x1,H-y1,x2,H-y2); c.setDash([])
def box(x,y,w,h,label=None,fill=LIGHT,stroke=TEAL):
    c.setFillColor(HexColor(fill));c.setStrokeColor(HexColor(stroke));c.setLineWidth(1)
    c.roundRect(x,H-y-h,w,h,5,fill=1,stroke=1)
    if label: txt(x+12,y+24,label,12,bold=True)
def p(x,y,s,width=740,size=10):
    st=ParagraphStyle('p',parent=style,fontSize=size,leading=size*1.4)
    ob=Paragraph(s,st); _,h=ob.wrap(width,500);ob.drawOn(c,x,H-y-h);return h
def arr(x1,y1,x2,y2,color=TEAL,width=1.5,both=False):
    line(x1,y1,x2,y2,color,width)
    def head(x,y,a):
        for d in [-0.45,0.45]: line(x,y,x-8*math.cos(a+d),y-8*math.sin(a+d),color,width)
    a=math.atan2(y2-y1,x2-x1);head(x2,y2,a)
    if both:head(x1,y1,a+math.pi)
def table(x,y,rows,widths,fs=10):
    data=[[Paragraph(str(s),ParagraphStyle('t',parent=style,fontSize=fs,leading=fs*1.3,textColor=white if i==0 else HexColor(INK))) for s in row] for i,row in enumerate(rows)]
    t=Table(data,colWidths=widths,hAlign='LEFT')
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),HexColor(TEAL)),('ROWBACKGROUNDS',(0,1),(-1,-1),[white,HexColor(LIGHT)]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7),('LINEBELOW',(0,0),(-1,0),0.5,HexColor(TEAL))]))
    _,h=t.wrap(760,500);t.drawOn(c,x,H-y-h);return h
def page(n,title,sub):
    c.setFillColor(white);c.rect(0,0,W,H,fill=1,stroke=0)
    txt(36,30,'RUMBO  /  PLANOS DEL PROTOTIPO',10,TEAL,True)
    txt(36,62,title,23,bold=True)
    p(36,76,sub,770,10)
    line(36,116,806,116,TEAL)
    line(36,558,806,558,'#CBDADD')
    txt(36,576,'02 NOV 2026  |  REV A  |  Diseño propuesto; sin pruebas físicas  |  No dibujado a escala',8,GRAY)
    txt(750,576,f'{n:02d} / 07',9,GRAY,True)
def end():c.showPage()

page(1,'Arquitectura de la estación','Referencia: Arduino Uno R3 de 5 V, una celda tipo barra de puente completo y cuatro cables, un HX711 y LCD 16x2 I2C de 5 V. Confirmar modelos reales antes del montaje.')
box(40,155,155,70,'Celda de carga');p(52,187,'Peso del paquete<br/>Una celda por estación',130)
box(257,155,130,70,'HX711');p(269,187,'Amplifica y digitaliza<br/>la señal del sensor',110)
box(452,155,140,70,'Arduino Uno R3');p(464,187,'Lee peso y controla<br/>la pantalla física',116)
arr(195,189,257,189);txt(202,178,'4 hilos',9)
arr(387,189,452,189);txt(393,178,'DT / SCK',9)
box(658,155,145,70,'PC + Rumbo');p(670,187,'Procesa imágenes y<br/>consulta el cotizador',120)
arr(592,189,658,189,both=True);txt(604,178,'USB',9)
box(452,297,140,65,'LCD 16x2 I2C');p(464,327,'RECOMENDADO:<br/>MOTOCICLETA',116,9)
arr(522,225,522,297);txt(534,266,'I2C',9)
box(658,280,145,60,'Cámara superior');p(670,310,'Largo y ancho',120)
box(658,365,145,60,'Cámara lateral');p(670,395,'Altura',120)
arr(685,280,685,225);txt(692,259,'USB',9)
line(803,396,817,396,TEAL);line(817,396,817,238,TEAL);line(817,238,775,238,TEAL);arr(775,238,775,225);txt(779,352,'USB',9)
box(40,280,347,145,'Qué está disponible y qué falta')
p(52,315,'<b>Reportado:</b> celdas, HX711 y Arduino.<br/><b>Por confirmar:</b> modelo de Arduino y capacidad de la celda.<br/><b>Propuesto:</b> dos cámaras, pantalla I2C, estructura, cableado y programa de integración.',320)
p(40,454,'<b>Entrada adicional en Rumbo:</b> origen, destino, urgencia y condiciones del paquete. El peso y el tamaño por sí solos no determinan el transporte óptimo.<br/><br/><b>Salida física:</b> medio recomendado. La asignación definitiva de vehículo y repartidor depende del proceso de despacho y de la flota disponible.',758,11)
end()

page(2,'Conexiones de la celda y el HX711','Esquema lógico por terminal. La posición de los pines en el dibujo no representa el orden físico del módulo: conectar siempre según las etiquetas impresas.')
box(40,138,160,234,'Celda de 4 cables')
box(297,138,174,234,'HX711')
box(635,138,168,234,'Arduino Uno R3')
left=[('E+','Excitación +'),('E-','Excitación -'),('A+','Señal +'),('A-','Señal -')]
for i,(pin,label) in enumerate(left):
    y=193+i*43;txt(51,y,label,10);txt(308,y,pin,11,bold=True);line(200,y-4,297,y-4,[RED,GRAY,GREEN,BLUE][i],2)
right=[('VCC','5V',RED),('GND','GND',GRAY),('DT / DOUT','D2',GREEN),('SCK / CLK','D3',BLUE)]
for i,(a,b,col) in enumerate(right):
    y=193+i*43;txt(374,y,a,10,bold=True);txt(648,y,b,11,bold=True);line(471,y-4,635,y-4,col,2)
txt(495,167,'Conexión directa',10,GRAY)
p(40,390,'<b>Colores del sensor:</b> no asumir que rojo, negro, blanco y verde significan lo mismo en todas las marcas. Confirmar E+, E-, señal + y señal - con la ficha del sensor recibido. Los colores del dibujo diferencian funciones; no sustituyen esa identificación.',760,11)
p(40,458,'<b>Canal utilizado:</b> A. Dejar B+ y B- sin conectar. Este plano corresponde a un HX711 con VCC y GND; si tiene VDD adicional, revisar su ficha antes de alimentarlo.<br/><b>Alimentación de referencia:</b> módulo HX711 compatible con 5 V desde el Uno. No alimentar desde VIN ni desde los 36 V genéricos del anuncio.<br/><b>Construcción:</b> hacer las conexiones con USB desconectado; mantener cortos y sujetos los cables del sensor.',760,10)
end()

page(3,'Pantalla física y conexiones USB','Pantalla elegida para este plano: LCD 16x2 con adaptador I2C PCF8574 y alimentación de 5 V. Una OLED puede tener otra tensión y otro circuito.')
box(40,145,205,225,'Arduino Uno R3')
box(525,145,278,225,'LCD 16x2 + adaptador I2C')
pins=[('5V','VCC',RED),('GND','GND',GRAY),('A4 / SDA','SDA',GREEN),('A5 / SCL','SCL',BLUE)]
for i,(a,b,col) in enumerate(pins):
    y=201+40*i;txt(57,y,a,11,bold=True);txt(540,y,b,11,bold=True);line(245,y-4,525,y-4,col,2)
txt(285,179,'Cuatro conexiones',10,GRAY)
box(610,181,175,61,fill='#D7E7BE',stroke=GREEN)
txt(620,204,'RECOMENDADO:',11,bold=True);txt(620,224,'MOTOCICLETA',11,bold=True)
p(40,391,'<b>5 V y GND compartidos:</b> distribuir los pines del Uno a HX711 y LCD con una bornera o protoboard. Todos comparten GND. No alimentar la pantalla desde un pin digital. Verificar el consumo total y las especificaciones del módulo.',760,10)
table(40,439,[['Cable / interfaz','Destino','Regla de montaje'],['USB de Arduino','PC: puerto serial COM','Lectura de peso y respuesta de recomendación por el mismo cable.'],['USB de cámara superior y lateral','Dos puertos USB de la PC','No se conectan al Arduino. Verificar captura simultánea.'],['D0 / RX y D1 / TX','Sin conexiones adicionales','El USB del Uno ya proporciona la interfaz serial con la PC.']], [170,200,390],9)
end()

page(4,'Montaje mecánico de la báscula','Propuesta para cajas de muestra de hasta 250 x 250 x 250 mm. Cotas en milímetros, orientativas y sujetas al sensor recibido; no son una certificación de capacidad.')
txt(40,147,'VISTA LATERAL DEL SENSOR',11,TEAL,True)
# Base y plataforma: carga entra por derecha, reacción en extremo izquierdo.
box(65,329,420,22,fill='#E7D6B9',stroke=INK)
box(150,258,260,30,fill='#D8E0E3',stroke=INK)
box(158,288,35,41,fill='#BFCBD0',stroke=INK)
box(368,222,35,36,fill='#BFCBD0',stroke=INK)
box(105,204,360,18,fill='#E7D6B9',stroke=INK)
for x in [167,183]:line(x,271,x,340,INK,2)
for x in [378,393]:line(x,208,x,270,INK,2)
c.setStrokeColor(HexColor(INK));c.ellipse(235,H-281,320,H-264)
arr(384,157,384,201);txt(283,150,'Peso de plataforma + paquete',10)
arr(89,283,154,302);txt(48,271,'Fijo a base',10)
arr(478,258,402,242);txt(430,247,'Carga',10)
arr(279,318,279,289);txt(215,317,'Holgura libre',10)
txt(140,375,'Un extremo a la base; el opuesto a la plataforma.',10,bold=True)
txt(530,147,'VISTA SUPERIOR / COTAS',11,TEAL,True)
box(540,174,230,192,fill='#F6F1E8',stroke=INK)
box(574,208,115,115,fill=LIGHT,stroke=TEAL)
txt(588,253,'Plataforma',10,bold=True);txt(602,273,'300 x 300',9)
box(548,181,15,15);box(743,181,15,15)
txt(698,254,'Arduino',9);txt(698,272,'HX711',9);txt(698,291,'LCD',9)
line(540,386,770,386);line(540,379,540,391);line(770,379,770,391);txt(634,402,'600',10)
line(788,174,788,366);line(781,174,795,174);line(781,366,795,366);txt(793,276,'500',10)
p(40,423,'<b>Base propuesta:</b> tablero rígido de 600 x 500 mm. <b>Plataforma:</b> 300 x 300 mm. Espesor inicial de tablero 12-15 mm, a verificar frente a flexión y carga. La capacidad efectiva depende también del montaje y de los límites de carga excéntrica de la celda.',760)
p(40,480,'<b>Antes de perforar:</b> medir distancia de agujeros y rosca de la celda. Elegir tornillos que no hagan fondo. Dejar libres el centro flexible y la plataforma; no añadir patas que transmitan su peso a la base. Sujetar cámaras, pantalla y cables a la base estacionaria. No conectar varias celdas en paralelo para este diseño.',760)
end()

page(5,'Ubicación de las dos cámaras','Dos vistas fijas para medir sin girar la caja. No basta con instalar dos cámaras: deben calibrarse y relacionarse con el sistema de coordenadas de la plataforma.')
# Elevación
txt(45,147,'ELEVACIÓN',11,TEAL,True)
line(70,380,450,380,INK,3);line(85,380,85,173,GRAY,5);line(85,173,352,173,GRAY,5)
box(270,179,65,26,'',fill='#D8E0E3');txt(277,196,'Superior',9)
box(211,288,113,84,'Caja',fill='#F1DCC2',stroke=INK)
line(180,373,350,373,INK,4)
box(403,290,45,26,fill='#D8E0E3');txt(406,308,'Lateral',8)
line(425,316,425,380,GRAY,4)
arr(302,209,302,281,BLUE);arr(398,303,330,303,BLUE)
line(292,207,180,373,BLUE,1,[4,3]);line(315,207,350,373,BLUE,1,[4,3])
txt(100,219,'Soporte ajustable',9);txt(100,235,'sobre base fija',9)
box(490,144,308,238,'Criterios para el montaje')
p(504,180,'<b>Superior:</b> eje aproximadamente perpendicular a la plataforma; debe ver la caja completa.<br/><br/><b>Lateral:</b> eje horizontal y vista completa desde la plataforma hasta la parte superior de la caja.<br/><br/><b>Inicio orientativo:</b> cámara superior a 500-800 mm de la plataforma y lateral a 400-700 mm de la zona de medición. Ajustar según campo de visión y enfoque reales.',278,10)
p(45,409,'<b>Calibración visual:</b> usar patrón de ajedrez de tamaño conocido para obtener intrínsecos y distorsión de cada cámara. Registrar su posición respecto de la plataforma; fijar resolución y enfoque. Si se mueve una cámara o cambia el enfoque, recalibrar.',750,11)
p(45,475,'<b>Compensar perspectiva:</b> estimar la altura y la posición de la cara lateral dentro de la geometría calibrada; usar la altura para corregir la escala de la vista superior. Una regla o patrón colocado solamente sobre la base no define la escala de todas las caras. Verificar las tres medidas con cajas conocidas de varias alturas. Usar fondo mate contrastante e iluminación difusa.',750,10)
end()

page(6,'Flujo de datos y salida física','Contrato propuesto para la futura programación. El enlace USB y la pantalla no calculan por sí mismos el medio recomendado; la decisión corresponde a Rumbo.')
table(40,140,[['Etapa','Responsable','Resultado'],['1. Pesar','Arduino + HX711','Tara, calibración y lectura estable en kg.'],['2. Medir','PC + dos cámaras + OpenCV','Largo, ancho y alto en cm; resultado validado.'],['3. Recomendar','Rumbo: cotización y sugerencia','Combina medidas con ruta, urgencia y restricciones.'],['4. Mostrar','PC a Arduino por USB; Arduino a LCD','Medio recomendado en la pantalla física.'],['5. Asignar','Módulo de despacho de Rumbo','Asignación definitiva según flota y disponibilidad.']], [85,225,450],10)
txt(40,378,'PROTOCOLO SERIAL PROPUESTO',11,TEAL,True)
box(40,393,760,79,fill='#F3F6F8',stroke='#CBDADD')
txt(53,415,'Arduino -> PC:   PESO,1.240,ESTABLE',11,bold=True)
txt(53,436,'PC -> Arduino:   MEDIO,MOTOCICLETA',11,bold=True)
txt(53,457,'PC -> Arduino:   ESTADO,ESPERANDO_DATOS     |     TARA   (PC -> Arduino)',10)
p(40,486,'Propuesta: 115200 baudios, 8N1, una línea por mensaje terminada en LF. La PC debe mantener abierto un único puerto COM y esperar a que el Arduino arranque tras abrirlo. Firmware y agente deben acordar este formato. Invalidar la recomendación al cambiar paquete o datos del envío; ante error o desconexión, mostrar estado pendiente en vez del resultado anterior.',760)
end()

page(7,'Materiales y puesta en marcha','Lista para preparar el prototipo. Los elementos disponibles se basan en lo reportado; el montaje y el software siguen pendientes de validación.')
table(40,138,[['Cant.','Elemento','Estado / especificación'],['1 + 1','Celda tipo barra y HX711','Recibidos. Una pareja en uso; capacidad y pinout por confirmar.'],['1','Arduino Uno R3 o compatible','Arduino disponible; confirmar modelo de 5 V.'],['1','LCD 16x2 + adaptador I2C de 5 V','Propuesto para este circuito. No usar LCD sin adaptador con este plano.'],['2','Cámaras USB y soportes rígidos','Por confirmar. Verificar captura simultánea y campo de visión.'],['1 juego','Base, plataforma, separadores y tornillos','Medir roscas del sensor antes de comprar tornillería.'],['1 juego','USB de datos, Dupont, bornera/protoboard','Pines soldados si faltan; GND común y conexiones firmes.'],['1 juego','Patrón impreso, regla y masa de referencia','Para calibrar cámaras, dimensiones y peso.']], [45,270,445],9)
txt(40,421,'PRUEBAS EN ORDEN',11,TEAL,True)
p(40,433,'1. Verificar pines y polaridad sin alimentación. 2. Leer HX711 y hacer tara con plataforma vacía. 3. Calibrar con masa conocida y repetir cargas en centro y esquinas. 4. Probar LCD con texto fijo. 5. Verificar ambas cámaras y calibrarlas. 6. Medir cajas conocidas. 7. Probar ida y vuelta serial. 8. Integrar Rumbo y comprobar cambio de paquete, falta de datos y desconexión.',760,10)
txt(40,501,'REFERENCIAS TÉCNICAS',9,TEAL,True)
for y,label,url in [(516,'Arduino Uno R3: pinout y funcionamiento','https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf'),(530,'SparkFun: HX711 y montaje de celdas','https://learn.sparkfun.com/tutorials/load-cell-amplifier-hx711-breakout-hookup-guide/all/'),(544,'OpenCV: calibración de cámaras','https://docs.opencv.org/4.12.0/dc/dbb/tutorial_py_calibration.html')]:
    txt(40,y,label,8,BLUE);txt(295,y,url,7,GRAY);c.linkURL(url,(40,H-y-3,802,H-y+9),relative=0)
end()
c.save()
print(OUT)
