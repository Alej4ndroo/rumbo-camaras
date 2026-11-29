/*
 * Rumbo: Arduino Uno + parallel MCUFRIEND 480x320 + HX711.
 * LCD_RST wired to Uno RESET, NOT A4. No microSD, no touch.
 * HX711: VCC=5V, DT=D10, SCK=D11. No microSD.
 */
#include <Adafruit_GFX.h>
#include "src/MCUFRIEND_kbv/MCUFRIEND_kbv.h"
#include <util/atomic.h>

#if !defined(__AVR_ATmega328P__)
#error Este programa corresponde al Arduino Uno R3 ATmega328P.
#endif

MCUFRIEND_kbv tft;
const uint16_t TFT_ID_OVERRIDE = 0; // 0=autodetect; set only to your confirmed controller ID
const uint8_t HX_DT = 10, HX_SCK = 11;
const uint16_t BG = 0x0864, ORANGE = 0xFB64, WHITE = 0xFFFF, ROAD = 0x2104;
char input[110];
uint8_t used = 0;
bool dropping = false, displayPending = false, hasData = false;
bool hasDimensions = false, weightStable = false;
float kg = 0, lengthCm = 0, widthCm = 0, heightCm = 0;
char medium[18] = "ESPERANDO";
unsigned long lastRaw = 0, lastDraw = 0;
int16_t vehicleX = 0, oldX = -70;

// Raw 24-bit conversion, gain 128. Timing matches HX711 protocol.
// ATOMIC prevents interrupts holding SCK high >60us (power-down).
long readHX() {
  unsigned long value = 0;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    for (byte i = 0; i < 24; i++) {
      digitalWrite(HX_SCK, HIGH);
      delayMicroseconds(1);
      value = (value << 1) | digitalRead(HX_DT);
      digitalWrite(HX_SCK, LOW);
      delayMicroseconds(1);
    }
    digitalWrite(HX_SCK, HIGH);
    delayMicroseconds(1);
    digitalWrite(HX_SCK, LOW);
  }
  if (value & 0x800000UL) value |= 0xFF000000UL;
  return (long)value;
}

void textAt(int16_t x, int16_t y, uint8_t size, const __FlashStringHelper *text) {
  tft.setCursor(x, y); tft.setTextSize(size); tft.setTextColor(WHITE, BG); tft.print(text);
}
void drawVehicle(int16_t x, int16_t y, uint8_t scale);
void repaint() {
  tft.fillRect(0, 48, tft.width(), 190, BG);
  textAt(18, 58, 2, F("PESO"));
  tft.setCursor(18, 83); tft.setTextSize(3);
  if (hasData) { tft.print(kg, 3); tft.print(F(" kg")); }
  else tft.print(F("-- kg"));
  if (hasData) textAt(18, 110, 1, weightStable ? F("ESTABLE") : F("ESTABILIZANDO"));
  textAt(18, 122, 2, F("LARGO x ANCHO x ALTO (cm)"));
  tft.setCursor(18, 147); tft.setTextSize(2);
  if (hasDimensions) {
    tft.print(lengthCm, 1); tft.print(F(" x ")); tft.print(widthCm, 1);
    tft.print(F(" x ")); tft.print(heightCm, 1);
  } else tft.print(F("-- x -- x --"));
  textAt(18, 178, 2, F("VOLUMEN:"));
  tft.setCursor(130, 178);
  if (hasDimensions) { tft.print(lengthCm * widthCm * heightCm, 1); tft.print(F(" cm3")); }
  else tft.print(F("-- cm3"));
  textAt(18, 210, 2, F("MEDIO:"));
  tft.setCursor(100, 210); tft.setTextColor(ORANGE, BG);
  if (!strcmp(medium, "PENDIENTE")) tft.print(F("PENDIENTE DE IA"));
  else tft.print(medium);
  bool recommended = strcmp(medium, "SIN OPCION") && strcmp(medium, "ESPERANDO") && strcmp(medium, "PENDIENTE");
  tft.drawFastVLine(322, 58, 165, ORANGE);
  if (recommended) {
    textAt(337, 65, 1, F("RECOMENDADO POR IA"));
    drawVehicle(338, 108, 2);
  } else {
    textAt(342, 105, 2, F("RUMBO"));
    textAt(338, 140, 1, F("Esperando resultado"));
  }
  tft.setTextColor(WHITE, BG);
}
bool readFloat(char *token, float &result) {
  if (!token || !*token) return false;
  char *end;
  result = strtod(token, &end);
  return !*end && isfinite(result) && result >= 0 && result < 10000;
}
void command() {
  if (!strcmp(input, "HELLO")) { Serial.println(F("RUMBO,1")); return; }
  char *p = strtok(input, ",");
  if (!p) return;
  bool onlyWeight = !strcmp(p, "WEIGHT");
  if (!onlyWeight && strcmp(p, "SHOW")) return;
  char *seq = strtok(NULL, ",");
  if (!seq || strlen(seq) != 8) return;
  char sequence[9]; strcpy(sequence, seq);
  if (onlyWeight) {
    char *token = strtok(NULL, ",");
    if (!token || !*token) return;
    char *end;
    float value = strtod(token, &end);
    if (*end || !isfinite(value) || value <= -10000 || value >= 10000) return;
    char *stable = strtok(NULL, ",");
    if (!stable || (strcmp(stable, "0") && strcmp(stable, "1")) || strtok(NULL, ",")) return;
    kg = value; weightStable = !strcmp(stable, "1");
    hasData = true; hasDimensions = false; displayPending = true;
    strcpy(medium, "PENDIENTE"); vehicleX = 0;
    Serial.print(F("ACK,")); Serial.println(sequence);
    return;
  }
  float values[4];
  for (byte i = 0; i < 4; i++) if (!readFloat(strtok(NULL, ","), values[i])) return;
  char *name = strtok(NULL, ",");
  if (!name || strlen(name) > 17 || strtok(NULL, ",")) return;
  const char *names[] = {"motocicleta", "bicicleta", "camioneta", "dron", "camion", "automovil", "SIN_OPCION", "PENDIENTE"};
  bool allowed = false;
  for (byte i = 0; i < 8; i++) if (!strcmp(name, names[i])) allowed = true;
  if (!allowed) return;
  kg = values[0]; lengthCm = values[1]; widthCm = values[2]; heightCm = values[3];
  strcpy(medium, name);
  for (byte i = 0; medium[i]; i++) {
    if (medium[i] >= 'a' && medium[i] <= 'z') medium[i] -= 32;
    if (medium[i] == '_') medium[i] = ' ';
  }
  hasData = true; hasDimensions = true; weightStable = true; displayPending = true;
  vehicleX = 0;
  // ACK confirms parsed data; painting happens after draining the RX buffer.
  Serial.print(F("ACK,")); Serial.println(sequence);
}
void serialTick() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      if (!dropping && used) { input[used] = 0; command(); }
      used = 0; dropping = false;
    } else if (!dropping) {
      if (used < sizeof(input) - 1) input[used++] = c;
      else { dropping = true; used = 0; }
    }
  }
}
// Vector drawings: larger in the result panel, smaller on the road.
// Every shape comes from the medium received over USB; no fixed default motorcycle.
void drawVehicle(int16_t x, int16_t y, uint8_t scale) {
  #define LINE(a,b,c,d,color) tft.drawLine(x+(a)*scale,y+(b)*scale,x+(c)*scale,y+(d)*scale,color)
  #define CIRCLE(a,b,r,color) tft.drawCircle(x+(a)*scale,y+(b)*scale,(r)*scale,color)
  #define DISC(a,b,r,color) tft.fillCircle(x+(a)*scale,y+(b)*scale,(r)*scale,color)
  #define BOX(a,b,w,h,color) tft.fillRect(x+(a)*scale,y+(b)*scale,(w)*scale,(h)*scale,color)
  if (!strcmp(medium, "BICICLETA")) {
    CIRCLE(10,25,8,WHITE); CIRCLE(47,25,8,WHITE);
    LINE(10,25,22,9,ORANGE); LINE(22,9,33,25,ORANGE);
    LINE(10,25,33,25,ORANGE); LINE(33,25,42,8,ORANGE);
    LINE(22,9,42,8,ORANGE); LINE(40,3,47,25,ORANGE);
    LINE(39,3,48,3,WHITE); LINE(18,7,27,7,WHITE);
  } else if (!strcmp(medium, "MOTOCICLETA")) {
    DISC(10,25,8,WHITE); DISC(47,25,8,WHITE);
    DISC(10,25,4,ROAD); DISC(47,25,4,ROAD);
    BOX(17,12,22,10,ORANGE); BOX(14,8,17,4,WHITE);
    LINE(10,25,26,19,ORANGE); LINE(39,5,47,25,WHITE);
    LINE(38,5,47,5,WHITE); DISC(30,-2,5,WHITE);
    LINE(28,3,23,12,WHITE); LINE(23,12,35,17,WHITE);
    LINE(29,4,39,8,WHITE);
  } else if (!strcmp(medium, "DRON")) {
    LINE(9,5,45,25,WHITE); LINE(9,25,45,5,WHITE);
    CIRCLE(9,5,7,WHITE); CIRCLE(45,25,7,WHITE);
    CIRCLE(9,25,7,WHITE); CIRCLE(45,5,7,WHITE);
    BOX(21,10,13,10,ORANGE);
    LINE(22,20,20,28,WHITE); LINE(33,20,35,28,WHITE);
  } else if (!strcmp(medium, "CAMIONETA") || !strcmp(medium, "CAMION")) {
    BOX(2,1,32,23,ORANGE); BOX(34,10,19,14,WHITE);
    BOX(37,12,10,6,BG);
    DISC(12,26,7,WHITE); DISC(44,26,7,WHITE);
    DISC(12,26,3,ROAD); DISC(44,26,3,ROAD);
    LINE(8,7,28,7,WHITE);
  } else if (!strcmp(medium, "AUTOMOVIL")) {
    BOX(2,15,53,10,ORANGE); BOX(15,5,27,13,ORANGE);
    BOX(19,8,9,7,BG); BOX(31,8,8,7,BG);
    DISC(13,26,7,WHITE); DISC(44,26,7,WHITE);
    DISC(13,26,3,ROAD); DISC(44,26,3,ROAD);
  }
  #undef LINE
  #undef CIRCLE
  #undef DISC
  #undef BOX
}
void animateRoad() {
  if (millis() - lastDraw < 90 || used) return;
  lastDraw = millis();
  const int y = tft.height() - 65;
  tft.fillRect(oldX - 2, y - 10, 65, 53, ROAD);
  for (int x = 0; x < tft.width(); x += 55) tft.fillRect(x, y + 42, 26, 3, WHITE);
  bool recommended = strcmp(medium, "SIN OPCION") && strcmp(medium, "ESPERANDO") && strcmp(medium, "PENDIENTE");
  if (recommended) {
    drawVehicle(vehicleX, y, 1); oldX = vehicleX;
    vehicleX += 5;
    if (vehicleX > tft.width()) vehicleX = -60;
  } else oldX = -70;
}

void setup() {
  Serial.begin(115200);
  pinMode(HX_SCK, OUTPUT); digitalWrite(HX_SCK, LOW); pinMode(HX_DT, INPUT);
  // Local patched driver never configures/toggles A4 as LCD reset.
  uint16_t id = TFT_ID_OVERRIDE ? TFT_ID_OVERRIDE : tft.readID();
  // For write-only shields, change this fallback if your known controller differs.
  if (id == 0xD3D3 || id == 0xFFFF || id == 0x0000) id = 0x9486;
  tft.begin(id); tft.setRotation(1); tft.setTextWrap(false);
  pinMode(HX_DT, INPUT);
  tft.fillScreen(BG); tft.fillRect(0, 0, tft.width(), 42, ORANGE);
  textAt(18, 10, 3, F("RUMBO"));
  repaint();
  tft.fillRect(0, tft.height() - 80, tft.width(), 80, ROAD);
  textAt(18, tft.height() - 18, 1, F("Vista ilustrativa - no es seguimiento GPS"));
  Serial.println(F("RUMBO,1"));
}
void loop() {
  serialTick();
  if (millis() - lastRaw >= 90 && digitalRead(HX_DT) == LOW) {
    long raw = readHX(); lastRaw = millis();
    Serial.print(F("RAW,1,")); Serial.println(raw);
  }
  serialTick();
  if (displayPending && !used) {
    displayPending = false;
    tft.fillRect(0, tft.height() - 80, tft.width(), 62, ROAD);
    oldX = -70;
    repaint();
  }
  animateRoad();
}
