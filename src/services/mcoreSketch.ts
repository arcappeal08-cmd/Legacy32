export const MCORE_ARDUINO_INO = `/*
  Makeblock mCore robot - web control + autonomous mode (Arduino version)
  Board in Arduino IDE: Arduino Uno   |   Serial: 115200 baud
  Works with Mosaico BLE / USB Web Serial controller.

  Wiring used:
    DHT11            -> pin 9   (Port 2, 5V + GND)
    Ultrasonic       -> Port 1  (single signal pin 12)
    Motors           -> M1 + M2
    7-segment display-> Port 3  (CLK = A3, DIO = A2)  <- NOT Port 2 (shares pin 9 with DHT11)
    4xAA Battery     -> Optional 2:1 resistor divider (10k + 10k) on Port 4 (A0 or A1)
    Built-in         -> light sensor (A6), button (A7), RGB LEDs (pin 13), buzzer (pin 8)

  Button: short press = switch MANUAL <-> AUTONOMOUS, hold 0.8 s = STOP (manual)
  RGB LED: cycles through the colours (slow = manual, fast = autonomous),
           solid red = obstacle close, white flash = web "Beep"

  Libraries (Library Manager): "DHT sensor library" (Adafruit) + "Adafruit Unified Sensor"
                               "Adafruit NeoPixel"  (only if USE_RGB_LED = 1)
                               "TM1637" by Avishay Orpaz  (only if USE_7SEG = 1)

  Commands from the web page (newline-terminated):
    D <l> <r>   tank drive -255..255      M <0|1>   manual / autonomous
    A <spd> <cm> autonomous speed + turn distance    F <0|1>  block forward near obstacles
    B beep      S <0|1> mute buzzer       X stop     Q ping -> OK
  Sent to the page:
    H mcore  |  T dist temp*10 hum light% auto motorL motorR vbat  (5 per second)
  No-data values: dist -1, temp -999, hum -1, vbat -1.00 (never invented)

  NOTE: Serial uses pins 0/1, shared with the Bluetooth/2.4G module. Remove it while uploading.
*/

#include <DHT.h>

// ======================= USER CONFIG =======================
#define USE_RGB_LED       1     // 0 = don't use the on-board RGB LEDs (no NeoPixel library needed)
#define RGB_CYCLE         1     // 1 = LEDs cycle through the colours; 0 = solid blue (manual) / green (auto)
#define LDR_BRIGHT_HIGH   1     // 1 = higher reading means brighter; 0 = reverse
#define LDR_MIN           0     // raw reading in darkness   (adjust to your sensor)
#define LDR_MAX           1023  // raw reading in bright light
#define INVERT_M1         1     // flip if a wheel spins the wrong way
#define INVERT_M2         0
#define SWAP_MOTORS       0     // 1 if left and right are swapped
#define USE_7SEG          1     // 0 = no 7-segment display (no TM1637 library needed)
#define SEG_SCREEN_MS     1500  // how long each 7-segment screen is shown
#define SEG_BRIGHTNESS    5     // 0 (dim) .. 7 (bright)

// 4 x AA Battery Pack Telemetry (Alkaline: 4.4V..6.4V, NiMH: 4.2V..5.6V)
// mCore regulates the 4xAA pack to 5V for the ATmega328P and has no built-in battery ADC pin.
// Set VBAT_PIN to 0 (Port 4 A0) or 1 (Port 4 A1) if you wire a 2:1 resistor divider (10k + 10k).
// Leave at -1 when no divider is wired -> reports -1.00 / "b---" (never invents voltage).
#define VBAT_PIN          -1    // -1 = disabled, 0 = Port 4 (A0), 1 = Port 4 (A1)
#define VBAT_DIV_RATIO    2.0f  // 2.0 for equal 10k + 10k divider (keeps <= 3.2V on pin)
#define VBAT_MIN_V        4.4f  // 4xAA Alkaline empty (~1.1V/cell). Use 4.2f for 4xAA NiMH.
#define VBAT_MAX_V        6.4f  // 4xAA Alkaline fresh (~1.6V/cell). Use 5.6f for 4xAA NiMH.
// ===========================================================

#if USE_7SEG
#include <TM1637Display.h>
#endif

// ---------- Pins (mCore) ----------
const uint8_t DHT_PIN      = 9;      // Port 2, first pin
const uint8_t US_SIG_PIN   = 12;     // Port 1, signal pin of the Makeblock ultrasonic module
const uint8_t LIGHT_PIN    = A6;     // built-in light sensor
const uint8_t BTN_PIN      = A7;     // built-in button
const uint8_t BUZZER_PIN   = 8;
const uint8_t RGB_PIN      = 13;     // built-in RGB LEDs (2)
// 7-segment display (TM1637). Port 3 = A2 (s1) + A3 (s2). Port 2 is NOT usable: it shares pin 9 with DHT11.
const uint8_t SEG_CLK_PIN  = A3;
const uint8_t SEG_DIO_PIN  = A2;
const uint8_t M1_PWM_PIN = 6, M1_DIR_PIN = 7;
const uint8_t M2_PWM_PIN = 5, M2_DIR_PIN = 4;

DHT dht(DHT_PIN, DHT11);

#if USE_7SEG
TM1637Display seg(SEG_CLK_PIN, SEG_DIO_PIN);
const uint8_t L_d = SEG_B | SEG_C | SEG_D | SEG_E | SEG_G;
const uint8_t L_t = SEG_D | SEG_E | SEG_F | SEG_G;
const uint8_t L_H = SEG_B | SEG_C | SEG_E | SEG_F | SEG_G;
const uint8_t L_L = SEG_D | SEG_E | SEG_F;
const uint8_t L_b = SEG_C | SEG_D | SEG_E | SEG_F | SEG_G;
const uint8_t L_A = SEG_A | SEG_B | SEG_C | SEG_E | SEG_F | SEG_G;
const uint8_t L_u = SEG_C | SEG_D | SEG_E;
const uint8_t L_o = SEG_C | SEG_D | SEG_E | SEG_G;
const uint8_t L_n = SEG_C | SEG_E | SEG_G;
const uint8_t L_DASH = SEG_G;
#endif

#if USE_RGB_LED
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel rgb(2, RGB_PIN, NEO_GRB + NEO_KHZ800);
#endif

// ---------- Tuning ----------
const uint8_t  STOP_CM        = 15;     // manual mode: block forward closer than this
const uint16_t US_TIMEOUT_US  = 8000;   // about 137 cm maximum range
const int      MOTOR_MIN_PWM  = 25;
const uint16_t CMD_TIMEOUT_MS = 400;    // no "D" command for this long -> stop

// ---------- State ----------
float    tempC = NAN, humidity = NAN;
float    vbatV = -1.0f;                 // -1.0 = no VBAT divider wired
int      ldrS = 0;
int      distCm = -1;

bool     autoMode = false;
bool     blockFwd = true;
bool     muted = false;
int      cmdL = 0, cmdR = 0, outL = 0, outR = 0;
uint32_t cmdT = 0, flashUntil = 0;
uint8_t  autoSpeed = 150, autoThr = 25;
uint8_t  autoState = 0;
bool     turnDir = false;
uint16_t turnMs = 500;
uint32_t autoT = 0;

bool     btnDown = false, longDone = false;
uint32_t btnT = 0;

char     lineBuf[28];
uint8_t  lineLen = 0;

uint32_t tUS = 0, tDrive = 0, tLdr = 0, tDHT = 0, tTele = 0, tLed = 0, tSeg = 0, tBat = 0;

// ---------- Internal Vcc calibration + 4xAA divider read ----------
static float readVccV() {
#if defined(__AVR_ATmega328P__) || defined(__AVR_ATmega168__)
  ADMUX = _BV(REFS0) | _BV(MUX3) | _BV(MUX2) | _BV(MUX1);
  delayMicroseconds(350);
  ADCSRA |= _BV(ADSC);
  while (bit_is_set(ADCSRA, ADSC));
  uint8_t low  = ADCL;
  uint8_t high = ADCH;
  long result = ((long)high << 8) | low;
  if (result <= 0) return 5.0f;
  return 1.1253f * 1023.0f / (float)result;
#else
  return 5.0f;
#endif
}

static float readBatteryV() {
#if VBAT_PIN >= 0
  int adc = analogRead(A0 + VBAT_PIN);
  float vref = readVccV();
  return (adc / 1023.0f) * vref * VBAT_DIV_RATIO;
#else
  return -1.0f;
#endif
}

static int batteryPercent(float v) {
  if (v < 0.0f) return -1;
  float pct = ((v - VBAT_MIN_V) / (VBAT_MAX_V - VBAT_MIN_V)) * 100.0f;
  return constrain((int)(pct + 0.5f), 0, 100);
}

// ---------- Buzzer (rate-limited, can be muted) ----------
static void beep(uint16_t freq, uint16_t ms) {
  static uint32_t last = 0;
  uint32_t now = millis();
  if (muted || now - last < 250) return;
  last = now;
  tone(BUZZER_PIN, freq, ms);
}

// ---------- Motors ----------
static void setMotor(uint8_t dirPin, uint8_t pwmPin, int v, bool invert) {
  if (invert) v = -v;
  v = constrain(v, -255, 255);
  if (abs(v) < MOTOR_MIN_PWM) v = 0;
  digitalWrite(dirPin, v >= 0 ? HIGH : LOW);
  analogWrite(pwmPin, abs(v));
}

static void driveMotors(int l, int r) {
#if SWAP_MOTORS
  int t = l; l = r; r = t;
#endif
  setMotor(M1_DIR_PIN, M1_PWM_PIN, l, INVERT_M1);
  setMotor(M2_DIR_PIN, M2_PWM_PIN, r, INVERT_M2);
}

// ---------- Sensors ----------
static int readDistanceCm() {
  pinMode(US_SIG_PIN, OUTPUT);
  digitalWrite(US_SIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(US_SIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(US_SIG_PIN, LOW);
  pinMode(US_SIG_PIN, INPUT);
  unsigned long d = pulseIn(US_SIG_PIN, HIGH, US_TIMEOUT_US);
  return d ? (int)(d / 58) : -1;                       // -1 = no echo
}

static int ldrPercent() {
  int p = map(ldrS, LDR_MIN, LDR_MAX, 0, 100);
#if !LDR_BRIGHT_HIGH
  p = 100 - p;
#endif
  return constrain(p, 0, 100);
}

static void readDHT() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (!isnan(t) && !isnan(h)) { tempC = t; humidity = h; }
  else                        { tempC = NAN; humidity = NAN; }   // no valid reading = no data
}

// ---------- Behaviour ----------
static void runAuto(int &l, int &r) {
  uint32_t now = millis();
  switch (autoState) {
    case 0:                                            // drive forward
      l = r = autoSpeed;
      if (distCm > 0 && distCm < autoThr) { autoState = 1; autoT = now; l = r = 0; }
      break;
    case 1:                                            // back up
      l = r = -autoSpeed;
      if (now - autoT > 350) {
        autoState = 2; autoT = now;
        turnDir = random(2);
        turnMs = random(350, 900);
      }
      break;
    default:                                           // turn a random way
      l = turnDir ? autoSpeed : -autoSpeed;
      r = -l;
      if (now - autoT > turnMs) autoState = 0;
      break;
  }
}

static void updateMotors() {
  int l = 0, r = 0;
  uint32_t now = millis();
  if (autoMode) {
    runAuto(l, r);
  } else {
    if (now - cmdT < CMD_TIMEOUT_MS) { l = cmdL; r = cmdR; }
    if (blockFwd && distCm > 0 && distCm < STOP_CM) {
      if (l > 0) l = 0;
      if (r > 0) r = 0;
    }
  }
  outL = l; outR = r;
  driveMotors(l, r);
}

static void setAuto(bool on) {
  autoMode = on;
  autoState = 0;
  cmdL = cmdR = 0;
  outL = outR = 0;
  driveMotors(0, 0);
}

// ---------- RGB LED ----------
static void updateLed() {
#if USE_RGB_LED
  static uint16_t hue = 0;
  uint32_t c0, c1;
  if (millis() < flashUntil) {
    c0 = c1 = rgb.Color(60, 60, 60);                              // web beep
  } else if (distCm > 0 && distCm < STOP_CM) {
    c0 = c1 = rgb.Color(90, 0, 0);                                // obstacle close
  } else {
#if RGB_CYCLE
    hue += autoMode ? 900 : 300;
    c0 = rgb.gamma32(rgb.ColorHSV(hue, 255, 90));
    c1 = rgb.gamma32(rgb.ColorHSV(hue + 32768, 255, 90));
#else
    c0 = c1 = autoMode ? rgb.Color(0, 50, 0) : rgb.Color(0, 0, 60);
#endif
  }
  rgb.setPixelColor(0, c0);
  rgb.setPixelColor(1, c1);
  rgb.show();
#endif
}

// ---------- 7-segment display ----------
// Cycles through: mode (Auto / HAnd), d = distance cm, t = temperature C, H = humidity %, L = light %, b = 4xAA battery %.
#if USE_7SEG
static void showValue(uint8_t letter, bool has, int value) {
  if (!has) {
    const uint8_t d[4] = { letter, L_DASH, L_DASH, L_DASH };
    seg.setSegments(d);
    return;
  }
  seg.setSegments(&letter, 1, 0);
  seg.showNumberDec(constrain(value, 0, 999), false, 3, 1);
}
#endif

static void updateSeg(uint32_t now) {
#if USE_7SEG
  static uint8_t screen = 0;
  static uint32_t screenT = 0, lastKey = 0xFFFFFFFF;
  if (now - screenT >= SEG_SCREEN_MS) { screenT = now; screen = (screen + 1) % 6; lastKey = 0xFFFFFFFF; }

  bool has = true;
  int value = 0;
  switch (screen) {
    case 0: value = autoMode; break;
    case 1: has = distCm > 0;     value = distCm; break;
    case 2: has = !isnan(tempC);  value = has ? (int)(tempC + 0.5f) : 0; break;
    case 3: has = !isnan(humidity); value = has ? (int)(humidity + 0.5f) : 0; break;
    case 4: value = ldrPercent(); break;
    default: {
      int bp = batteryPercent(vbatV);
      has = bp >= 0;
      value = has ? bp : 0;
    } break;
  }
  uint32_t key = ((uint32_t)screen << 24) | ((uint32_t)has << 16) | (uint16_t)value;
  if (key == lastKey) return;
  lastKey = key;

  switch (screen) {
    case 0: {
      const uint8_t a[4] = { L_A, L_u, L_t, L_o };
      const uint8_t m[4] = { L_H, L_A, L_n, L_d };
      seg.setSegments(value ? a : m);
    } break;
    case 1: showValue(L_d, has, value); break;
    case 2: showValue(L_t, has, value); break;
    case 3: showValue(L_H, has, value); break;
    case 4: showValue(L_L, has, value); break;
    default: showValue(L_b, has, value); break;
  }
#endif
}

// ---------- Button ----------
static void pollButton(uint32_t now) {
  bool pressed = analogRead(BTN_PIN) < 200;
  if (pressed && !btnDown) {
    btnDown = true; btnT = now; longDone = false;
  } else if (pressed && btnDown && !longDone && now - btnT > 800) {
    longDone = true;
    setAuto(false);
    beep(900, 150);
  } else if (!pressed && btnDown) {
    btnDown = false;
    if (!longDone && now - btnT > 30) {
      setAuto(!autoMode);
      beep(autoMode ? 1800 : 1200, 80);
    }
  }
}

// ---------- Serial commands ----------
static int nextInt(char *&p) {
  while (*p == ' ') p++;
  bool neg = false;
  if (*p == '-') { neg = true; p++; }
  int v = 0;
  while (*p >= '0' && *p <= '9') { v = v * 10 + (*p - '0'); p++; }
  return neg ? -v : v;
}

static void handleLine(char *p) {
  char c = *p++;
  switch (c) {
    case 'D': {
      int l = nextInt(p);
      int r = nextInt(p);
      cmdL = constrain(l, -255, 255);
      cmdR = constrain(r, -255, 255);
      cmdT = millis();
    } break;
    case 'M': setAuto(nextInt(p) != 0); break;
    case 'A': {
      int s = nextInt(p);
      int t = nextInt(p);
      autoSpeed = constrain(s, 60, 255);
      autoThr   = constrain(t, 8, 100);
    } break;
    case 'F': blockFwd = nextInt(p) != 0; break;
    case 'S': muted = nextInt(p) != 0; if (muted) noTone(BUZZER_PIN); break;
    case 'B': beep(1400, 120); flashUntil = millis() + 300; break;
    case 'X': setAuto(false); break;
    case 'Q': Serial.println(F("OK")); break;
  }
}

static void pollSerial() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\\n' || ch == '\\r') {
      if (lineLen > 0) { lineBuf[lineLen] = 0; handleLine(lineBuf); lineLen = 0; }
    } else if (lineLen < sizeof(lineBuf) - 1) {
      lineBuf[lineLen++] = ch;
    } else {
      lineLen = 0;
    }
  }
}

static void sendTelemetry() {
  Serial.print(F("T "));
  Serial.print(distCm);                                  Serial.print(' ');
  Serial.print(isnan(tempC) ? -999 : (int)(tempC * 10)); Serial.print(' ');
  Serial.print(isnan(humidity) ? -1 : (int)humidity);    Serial.print(' ');
  Serial.print(ldrPercent());                            Serial.print(' ');
  Serial.print(autoMode ? 1 : 0);                        Serial.print(' ');
  Serial.print(outL);                                    Serial.print(' ');
  Serial.print(outR);                                    Serial.print(' ');
  Serial.println(vbatV < 0.0f ? -1.0f : vbatV, 2);
}

// ======================= SETUP / LOOP =======================
void setup() {
  Serial.begin(115200);
  dht.begin();

  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(M1_DIR_PIN, OUTPUT); pinMode(M1_PWM_PIN, OUTPUT);
  pinMode(M2_DIR_PIN, OUTPUT); pinMode(M2_PWM_PIN, OUTPUT);
  randomSeed(analogRead(LIGHT_PIN));

#if USE_RGB_LED
  rgb.begin();
  rgb.setBrightness(255);
#endif

  ldrS = analogRead(LIGHT_PIN);
  readDHT();
  vbatV = readBatteryV();
  updateLed();
#if USE_7SEG
  seg.setBrightness(SEG_BRIGHTNESS);
#endif
  beep(1200, 120);
  Serial.println(F("H mcore"));
}

void loop() {
  uint32_t now = millis();

  pollSerial();
  pollButton(now);

  if (now - tUS >= 60)     { tUS = now;    distCm = readDistanceCm(); }
  if (now - tDrive >= 20)  { tDrive = now; updateMotors(); }
  if (now - tLdr >= 20)    { tLdr = now;   ldrS = (ldrS * 7 + analogRead(LIGHT_PIN)) / 8; }
  if (now - tDHT >= 2000)  { tDHT = now;   readDHT(); }
  if (now - tBat >= 1000)  { tBat = now;   vbatV = readBatteryV(); }
  if (now - tTele >= 200)  { tTele = now;  sendTelemetry(); }
  if (now - tLed >= 50)    { tLed = now;   updateLed(); }
  if (now - tSeg >= 250)   { tSeg = now;   updateSeg(now); }
}
`;

export const MCORE_DIAGNOSTIC_INO = `/*
  Makeblock mCore Zero-Library Motor & Sensor Test Sketch
  Board: Arduino Uno  |  Serial: 115200 baud
  No external libraries required — compiles directly in Arduino IDE.
*/

#define INVERT_M1    1
#define INVERT_M2    0
#define SWAP_MOTORS  0

const uint8_t M1_PWM_PIN = 6, M1_DIR_PIN = 7;
const uint8_t M2_PWM_PIN = 5, M2_DIR_PIN = 4;
const uint8_t US_SIG_PIN = 12;
const uint8_t LIGHT_PIN  = A6;
const uint8_t BUZZER_PIN = 8;

char lineBuf[28];
uint8_t lineLen = 0;
int cmdL = 0, cmdR = 0;
uint32_t cmdT = 0, tTele = 0;

static void setMotor(uint8_t dirPin, uint8_t pwmPin, int v, bool inv) {
  if (inv) v = -v;
  v = constrain(v, -255, 255);
  if (abs(v) < 25) v = 0;
  digitalWrite(dirPin, v >= 0 ? HIGH : LOW);
  analogWrite(pwmPin, abs(v));
}

static void driveMotors(int l, int r) {
#if SWAP_MOTORS
  int t = l; l = r; r = t;
#endif
  setMotor(M1_DIR_PIN, M1_PWM_PIN, l, INVERT_M1);
  setMotor(M2_DIR_PIN, M2_PWM_PIN, r, INVERT_M2);
}

static int readDistanceCm() {
  pinMode(US_SIG_PIN, OUTPUT);
  digitalWrite(US_SIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(US_SIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(US_SIG_PIN, LOW);
  pinMode(US_SIG_PIN, INPUT);
  unsigned long us = pulseIn(US_SIG_PIN, HIGH, 8000);
  return us == 0 ? -1 : (int)(us / 58);
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(M1_DIR_PIN, OUTPUT); pinMode(M1_PWM_PIN, OUTPUT);
  pinMode(M2_DIR_PIN, OUTPUT); pinMode(M2_PWM_PIN, OUTPUT);
  tone(BUZZER_PIN, 1200, 100);
  Serial.println(F("H mcore-test"));
}

void loop() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\\n' || ch == '\\r') {
      if (lineLen > 0) {
        lineBuf[lineLen] = 0;
        if (lineBuf[0] == 'D') {
          sscanf(lineBuf + 1, "%d %d", &cmdL, &cmdR);
          cmdT = millis();
        } else if (lineBuf[0] == 'B') {
          tone(BUZZER_PIN, 1400, 120);
        } else if (lineBuf[0] == 'X') {
          cmdL = cmdR = 0;
        } else if (lineBuf[0] == 'Q') {
          Serial.println(F("OK"));
        }
        lineLen = 0;
      }
    } else if (lineLen < sizeof(lineBuf) - 1) {
      lineBuf[lineLen++] = ch;
    } else {
      lineLen = 0;
    }
  }

  uint32_t now = millis();
  if (now - cmdT > 400) { cmdL = 0; cmdR = 0; }
  driveMotors(cmdL, cmdR);

  if (now - tTele >= 200) {
    tTele = now;
    int d = readDistanceCm();
    int ldr = map(analogRead(LIGHT_PIN), 0, 1023, 0, 100);
    Serial.print(F("T "));
    Serial.print(d); Serial.print(F(" -999 -1 "));
    Serial.print(ldr); Serial.print(F(" 0 "));
    Serial.print(cmdL); Serial.print(' ');
    Serial.println(cmdR);
  }
}
`;

export interface SketchPreset {
  id: 'mcore_full' | 'mcore_test';
  name: string;
  filename: string;
  board: string;
  description: string;
  code: string;
}

export const SKETCH_PRESETS: SketchPreset[] = [
  {
    id: 'mcore_full',
    name: 'Mosaico mCore Rover (Full)',
    filename: 'mosaico_mcore_rover.ino',
    board: 'Arduino Uno / Makeblock mCore (ATmega328P)',
    description: 'Ultrasonic, DHT11, LDR, RGB LED, 7-seg display, battery divider, Auto & Manual',
    code: MCORE_ARDUINO_INO,
  },
  {
    id: 'mcore_test',
    name: 'mCore Minimal Test (No Libraries)',
    filename: 'mcore_motor_sensor_test.ino',
    board: 'Arduino Uno / Makeblock mCore (ATmega328P)',
    description: 'Zero external libraries — quick M1/M2 drive, ultrasonic, LDR & buzzer test',
    code: MCORE_DIAGNOSTIC_INO,
  },
];

export function patchSketchDefine(code: string, macro: string, value: string | number): string {
  const re = new RegExp(`(^#define\\s+${macro}\\s+)([^\\s/]+)`, 'm');
  if (!re.test(code)) return code;
  return code.replace(re, `$1${value}`);
}

export function readSketchDefine(code: string, macro: string): string | null {
  const re = new RegExp(`^#define\\s+${macro}\\s+([^\\s/]+)`, 'm');
  const match = code.match(re);
  return match ? match[1] : null;
}

