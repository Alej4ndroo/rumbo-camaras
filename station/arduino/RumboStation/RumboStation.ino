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
const uint16_t BG = 0x0864, ORANGE = 0xEB66, WHITE = 0xFFFF, ROAD = 0x08A5;
const uint16_t PANEL = 0x1948, BORDER = 0x2A0C, MUTED = 0xADB7, GREEN = 0x67B5;
char input[110];
uint8_t used = 0;
bool dropping = false, displayPending = false, hasData = false;
bool hasDimensions = false, weightStable = false;
float kg = 0, lengthCm = 0, widthCm = 0, heightCm = 0;
char medium[18] = "ESPERANDO";
unsigned long lastRaw = 0, lastDraw = 0, lastPacket = 0;
float shownKg = -10001, shownLength = -1, shownWidth = -1, shownHeight = -1;
bool firstPaint = true, resultScreen = false;
bool shownData = false, shownDimensions = false, shownStable = false, shownLive = false;
char shownMedium[18] = "";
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

// Only dirty value areas are repainted: no full-screen flashing per sample.
void label(int16_t x, int16_t y, uint8_t size, uint16_t color,
           uint16_t ground, const __FlashStringHelper *text) {
  tft.setCursor(x, y); tft.setTextSize(size); tft.setTextColor(color, ground); tft.print(text);
}
bool recommended() {
  return strcmp(medium, "SIN OPCION") && strcmp(medium, "ESPERANDO") && strcmp(medium, "PENDIENTE");
}
void drawVehicle(int16_t x, int16_t y, uint8_t scale, uint16_t ground);
void shell() {
  tft.fillScreen(BG);
  tft.fillRect(0, 0, 480, 3, ORANGE);
  label(16, 12, 3, WHITE, BG, F("RUMBO"));
  label(121, 16, 1, MUTED, BG, F("ESTACION DE ENVIO"));
  tft.drawFastHLine(12, 43, 456, BORDER);
  tft.fillRoundRect(12, 54, 284, 106, 8, PANEL);
  tft.fillRoundRect(308, 54, 160, 106, 8, PANEL);
  tft.fillRoundRect(12, 172, 284, 70, 8, PANEL);
  tft.fillRoundRect(308, 172, 160, 136, 8, PANEL);
  tft.fillRoundRect(12, 250, 284, 58, 8, ROAD);
  label(24, 65, 2, MUTED, PANEL, F("PESO"));
  label(320, 66, 1, MUTED, PANEL, F("VOLUMEN"));
  label(26, 181, 1, MUTED, PANEL, F("LARGO"));
  label(118, 181, 1, MUTED, PANEL, F("ANCHO"));
  label(210, 181, 1, MUTED, PANEL, F("ALTO"));
  tft.drawFastVLine(105, 183, 47, BORDER);
  tft.drawFastVLine(199, 183, 47, BORDER);
  for (int x = 26; x <= 210; x += 92) label(x, 229, 1, MUTED, PANEL, F("cm"));
  label(320, 184, 1, MUTED, PANEL, F("TRANSPORTE OPTIMO"));
}
void cameraValue(int16_t x, float value) {
  tft.fillRect(x, 198, 81, 27, PANEL);
  char text[16];
  if (hasDimensions) dtostrf(value, 1, 1, text); else strcpy(text, "--");
  tft.setTextSize(strlen(text) <= 4 ? 3 : 2);
  tft.setCursor(x, 199); tft.setTextColor(WHITE, PANEL); tft.print(text);
}
void connectionBadge() {
  if (resultScreen) return;
  const bool live = hasData && millis() - lastPacket < 10000UL;
  if (!firstPaint && live == shownLive && shownData == hasData) return;
  shownLive = live;
  tft.fillRect(348, 12, 120, 20, BG);
  tft.fillCircle(354, 21, 3, live ? GREEN : MUTED);
  label(365, 17, 1, live ? GREEN : MUTED, BG, live ? F("EN VIVO") : hasData ? F("ULTIMA LECTURA") : F("ESPERANDO USB"));
}
// The quoted vehicle takes the whole display; telemetry stays in a slim footer.
void resultShell() {
  tft.fillScreen(BG);
  tft.fillRect(0, 0, 480, 3, ORANGE);
  const byte size = strlen(medium) <= 11 ? 5 : 4;
  tft.setTextSize(size); tft.setTextColor(ORANGE, BG);
  tft.setCursor((480 - strlen(medium) * 6 * size) / 2, 8);
  tft.print(medium);
  drawVehicle(72, 90, 6, BG);
  tft.fillRect(0, 292, 480, 28, PANEL);
  strcpy(shownMedium, medium);
  vehicleX = 0;
}
void resultValues() {
  if (!firstPaint && kg == shownKg && lengthCm == shownLength &&
      widthCm == shownWidth && heightCm == shownHeight) return;
  tft.fillRect(0, 294, 480, 26, PANEL);
  tft.setCursor(12, 294); tft.setTextSize(2); tft.setTextColor(WHITE, PANEL);
  tft.print(kg, 3); tft.print(F(" kg   "));
  tft.print(lengthCm, 1); tft.print('x'); tft.print(widthCm, 1);
  tft.print('x'); tft.print(heightCm, 1); tft.print(F(" cm"));
  tft.setCursor(12, 313); tft.setTextSize(1); tft.setTextColor(MUTED, PANEL);
  tft.print(F("VOLUMEN ")); tft.print(lengthCm * widthCm * heightCm, 1);
  tft.print(F(" cm3  |  RUMBO - TRANSPORTE RECOMENDADO"));
  shownKg = kg; shownLength = lengthCm; shownWidth = widthCm; shownHeight = heightCm;
  firstPaint = false;
}
void repaint() {
  const bool result = recommended();
  if (result != resultScreen) {
    resultScreen = result; firstPaint = true;
    if (!result) { shell(); shownMedium[0] = 0; }
  }
  if (resultScreen) {
    if (firstPaint || strcmp(shownMedium, medium)) { resultShell(); firstPaint = true; }
    resultValues();
    return;
  }
  connectionBadge();
  bool changed = firstPaint || hasData != shownData;
  if (changed || abs(kg - shownKg) >= 0.0005f) {
    tft.fillRect(22, 88, 266, 49, PANEL);
    char text[18];
    if (hasData) dtostrf(kg, 1, 3, text); else strcpy(text, "--.---");
    const byte length = strlen(text);
    const byte size = length <= 6 ? 6 : (length <= 8 ? 5 : 4);
    tft.setTextSize(size); tft.setTextColor(WHITE, PANEL); tft.setCursor(24, 88); tft.print(text);
    label(24 + length * 6 * size + 5, 116, 2, MUTED, PANEL, F("kg"));
    shownKg = kg;
  }
  if (changed || shownStable != weightStable) {
    tft.fillRect(24, 142, 260, 10, PANEL);
    tft.fillCircle(27, 146, 3, !hasData ? MUTED : weightStable ? GREEN : ORANGE);
    label(37, 142, 1, !hasData ? MUTED : weightStable ? GREEN : ORANGE, PANEL,
          !hasData ? F("ESPERANDO BASCULA") : weightStable ? F("LECTURA ESTABLE") : F("ESTABILIZANDO..."));
    shownStable = weightStable;
  }
  bool dimensionChange = firstPaint || hasDimensions != shownDimensions;
  bool lengthChange = dimensionChange || abs(lengthCm - shownLength) >= .05f;
  bool widthChange = dimensionChange || abs(widthCm - shownWidth) >= .05f;
  bool heightChange = dimensionChange || abs(heightCm - shownHeight) >= .05f;
  if (lengthChange) cameraValue(24, lengthCm);
  if (widthChange) cameraValue(118, widthCm);
  if (heightChange) cameraValue(210, heightCm);
  if (lengthChange || widthChange || heightChange) {
    tft.fillRect(318, 88, 140, 63, PANEL);
    const float volume = lengthCm * widthCm * heightCm;
    const bool liters = volume >= 10000;
    char text[20];
    if (hasDimensions) dtostrf(liters ? volume / 1000 : volume, 1, 1, text); else strcpy(text, "--");
    tft.setTextSize(strlen(text) <= 7 ? 3 : 2);
    tft.setCursor(320, 96); tft.setTextColor(WHITE, PANEL); tft.print(text);
    label(320, 137, 1, MUTED, PANEL, liters ? F("litros") : F("cm3"));
  }
  if (strcmp(shownMedium, medium)) {
    tft.fillRect(318, 201, 142, 101, PANEL);
    label(320, 207, 2, WHITE, PANEL, !strcmp(medium, "SIN OPCION") ? F("SIN OPCION") : F("POR ELEGIR"));
    label(320, 236, 1, MUTED, PANEL, F("Pulsa Cotizar"));
    label(320, 250, 1, MUTED, PANEL, F("con IA en Rumbo"));
    strcpy(shownMedium, medium);
    tft.fillRoundRect(12, 250, 284, 58, 8, ROAD);
    vehicleX = 18; oldX = -70;
    if (!recommended()) {
      label(25, 264, 2, WHITE, ROAD, F("TU PROXIMO ENVIO"));
      label(25, 287, 1, MUTED, ROAD, F("Peso + medidas + transporte"));
    }
  }
  shownData = hasData; shownDimensions = hasDimensions;
  shownLength = lengthCm; shownWidth = widthCm; shownHeight = heightCm;
  firstPaint = false;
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
    strcpy(medium, "PENDIENTE"); lastPacket = millis();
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
  lastPacket = millis();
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
// Full-screen vector vehicles, without SD images or frame buffers.
// Every shape comes from the medium received over USB; no fixed default motorcycle.
void drawVehicle(int16_t x, int16_t y, uint8_t scale, uint16_t ground) {
  #define LINE(a,b,c,d,color) do { for (byte stroke=0; stroke < scale/2+1; stroke++) { tft.drawLine(x+(a)*scale+stroke,y+(b)*scale,x+(c)*scale+stroke,y+(d)*scale,color); tft.drawLine(x+(a)*scale,y+(b)*scale+stroke,x+(c)*scale,y+(d)*scale+stroke,color); } } while(0)
  #define CIRCLE(a,b,r,color) do { for (byte stroke=0; stroke < scale/2+1; stroke++) tft.drawCircle(x+(a)*scale,y+(b)*scale,(r)*scale-stroke,color); } while(0)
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
    DISC(10,25,4,ground); DISC(47,25,4,ground);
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
    BOX(37,12,10,6,ground);
    DISC(12,26,7,WHITE); DISC(44,26,7,WHITE);
    DISC(12,26,3,ground); DISC(44,26,3,ground);
    LINE(8,7,28,7,WHITE);
  } else if (!strcmp(medium, "AUTOMOVIL")) {
    BOX(2,15,53,10,ORANGE); BOX(15,5,27,13,ORANGE);
    BOX(19,8,9,7,ground); BOX(31,8,8,7,ground);
    DISC(13,26,7,WHITE); DISC(44,26,7,WHITE);
    DISC(13,26,3,ground); DISC(44,26,3,ground);
  }
  #undef LINE
  #undef CIRCLE
  #undef DISC
  #undef BOX
}
void animateRoad() {
  connectionBadge();
  if (!resultScreen || millis() - lastDraw < 140 || used) return;
  lastDraw = millis();
  // Move only the road: the large vehicle never leaves the visible area.
  tft.fillRect(0, 288, 480, 3, BG);
  for (int x = vehicleX - 60; x < 480; x += 60) tft.fillRect(x, 288, 30, 2, MUTED);
  vehicleX = (vehicleX + 6) % 60;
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
  shell();
  repaint();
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
    repaint();
  }
  animateRoad();
}
