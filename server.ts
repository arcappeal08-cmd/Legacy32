import 'dotenv/config';
import express from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { GoogleGenAI, Type } from '@google/genai';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;

interface AiAssistBody {
  prompt?: unknown;
  connectionState?: unknown;
  telemetry?: unknown;
  recentRows?: unknown;
  controllerState?: unknown;
}

function getGenAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '100kb' }));

  app.post('/api/ai/assist', async (req, res) => {
    const body = (req.body ?? {}) as AiAssistBody;
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

    if (!rawPrompt || rawPrompt.length > 1500) {
      res.status(400).json({
        error: 'Prompt must be a non-empty string up to 1500 characters.',
      });
      return;
    }

    const ai = getGenAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI rover diagnostics.',
      });
      return;
    }

    const connectionState =
      typeof body.connectionState === 'string' ? body.connectionState : 'disconnected';
    const telemetryContext = JSON.stringify(body.telemetry ?? {}, null, 2).slice(0, 4000);
    const controllerContext = JSON.stringify(body.controllerState ?? {}, null, 2).slice(
      0,
      1500,
    );
    const recentRowsContext = JSON.stringify(
      Array.isArray(body.recentRows) ? body.recentRows.slice(-12) : [],
    ).slice(0, 4000);

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `User Request: ${rawPrompt}`,
          '',
          `Connection State: ${connectionState}`,
          `Controller Settings: ${controllerContext}`,
          `Current Live Telemetry Snapshot: ${telemetryContext}`,
          `Recent Telemetry Samples (newest last): ${recentRowsContext}`,
        ].join('\n'),
        config: {
          systemInstruction: [
            'You are the Mosaico BLE Rover Engineering Co-Pilot for a Makeblock mCore / Web Bluetooth rover.',
            'Ground every observation strictly in the provided telemetry JSON. Never invent or hallucinate sensor numbers when fields are null or connectionState is disconnected.',
            'For battery assessment, evaluate voltageV and batteryPct against controllerState.batteryPack and batteryRangeV (e.g. 4 x AA Alkaline is 4.4V-6.4V with 6.0V nominal and 4.8V low warning; 4 x AA NiMH is 4.2V-5.6V with 4.8V nominal). If voltageV and batteryPct are both null, explicitly state that no live voltage sensor reading is arriving yet (noting that stock mCore v1.5 needs an analog voltage divider on A0-A3 or the Custom Sketch).',
            'Only emit suggestedActions when the user asks to configure, drive, tune, beep, mute, guard, or stop the rover.',
            'Allowed action types:',
            '- "set_auto_mode": value = 1 (autonomous) or 0 (manual)',
            '- "set_guard": value = 1 (block forward near obstacles) or 0 (allow)',
            '- "set_mute": value = 1 (mute buzzer) or 0 (unmute)',
            '- "set_speed_limit": value = 25, 60, or 100',
            '- "set_auto_params": value = speed (60..255), secondaryValue = thresholdCm (8..100)',
            '- "beep": value = 1',
            '- "stop": value = 1',
            'Keep answers concise, practical, and hardware-focused.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description:
                  'Concise engineering response grounded strictly in real telemetry or Makeblock mCore hardware facts.',
              },
              batteryAssessment: {
                type: Type.STRING,
                description:
                  'Short assessment of battery voltage and capacity, or explicit note that live battery telemetry is unavailable.',
              },
              suggestedActions: {
                type: Type.ARRAY,
                description: 'Optional executable rover commands matching user intent.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: {
                      type: Type.STRING,
                      description: 'Short button label, e.g. Enable Auto (140 PWM, 30 cm)',
                    },
                    type: {
                      type: Type.STRING,
                      description:
                        'One of: set_auto_mode, set_guard, set_mute, set_speed_limit, set_auto_params, beep, stop',
                    },
                    value: {
                      type: Type.INTEGER,
                      description: 'Primary integer argument for the action.',
                    },
                    secondaryValue: {
                      type: Type.INTEGER,
                      description:
                        'Optional secondary integer argument (used for set_auto_params thresholdCm).',
                    },
                  },
                  required: ['label', 'type', 'value'],
                },
              },
            },
            required: ['summary', 'batteryAssessment', 'suggestedActions'],
          },
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        summary?: string;
        batteryAssessment?: string;
        suggestedActions?: Array<{
          label: string;
          type: string;
          value: number;
          secondaryValue?: number;
        }>;
      };

      res.json({
        summary: parsed.summary ?? 'No response returned.',
        batteryAssessment: parsed.batteryAssessment ?? '',
        suggestedActions: Array.isArray(parsed.suggestedActions)
          ? parsed.suggestedActions.slice(0, 6)
          : [],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini request failed';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/arduino/capabilities', async (_req, res) => {
    try {
      const { stdout } = await execFileAsync('arduino-cli', ['version'], { timeout: 3000 });
      res.json({ cliAvailable: true, version: stdout.trim() });
    } catch {
      res.json({ cliAvailable: false, version: null });
    }
  });

  app.post('/api/arduino/compile', async (req, res) => {
    const body = (req.body ?? {}) as { code?: unknown; fqbn?: unknown };
    const code = typeof body.code === 'string' ? body.code : '';
    const fqbn =
      typeof body.fqbn === 'string' && /^[a-z0-9_:-]+$/i.test(body.fqbn.trim())
        ? body.fqbn.trim()
        : 'arduino:avr:uno';

    if (!code.trim() || code.length > 64000) {
      res.status(400).json({ error: 'Sketch source must be 1..64000 characters.' });
      return;
    }

    try {
      await execFileAsync('arduino-cli', ['version'], { timeout: 3000 });
    } catch {
      res.status(501).json({
        cliAvailable: false,
        error:
          'arduino-cli is not installed on this server host. Click Export .ino to compile in Arduino IDE (Sketch > Export Compiled Binary), then drop the .hex file here to flash over USB.',
      });
      return;
    }

    const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'mosaico-ino-'));
    const sketchDir = path.join(tmpBase, 'sketch');
    const outDir = path.join(tmpBase, 'out');
    const sketchFile = path.join(sketchDir, 'sketch.ino');

    try {
      await fs.mkdir(sketchDir, { recursive: true });
      await fs.mkdir(outDir, { recursive: true });
      await fs.writeFile(sketchFile, code, 'utf8');

      const { stdout, stderr } = await execFileAsync(
        'arduino-cli',
        ['compile', '--fqbn', fqbn, '--output-dir', outDir, sketchDir],
        { timeout: 45000, maxBuffer: 1024 * 1024 },
      );

      const files = await fs.readdir(outDir);
      const hexFile =
        files.find((f) => f.endsWith('.ino.hex') && !f.includes('with_bootloader')) ??
        files.find((f) => f.endsWith('.hex'));

      if (!hexFile) {
        res.status(500).json({
          cliAvailable: true,
          error: 'Compilation finished without producing a .hex file.',
          logs: `${stdout}\n${stderr}`.trim(),
        });
        return;
      }

      const hexContent = await fs.readFile(path.join(outDir, hexFile), 'utf8');
      res.json({
        cliAvailable: true,
        hex: hexContent,
        hexFilename: hexFile,
        logs: `${stdout}\n${stderr}`.trim(),
      });
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      res.status(422).json({
        cliAvailable: true,
        error: e.message || 'Sketch compilation failed.',
        logs: `${e.stdout ?? ''}\n${e.stderr ?? ''}`.trim(),
      });
    } finally {
      await fs.rm(tmpBase, { recursive: true, force: true }).catch(() => {});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Mosaico BLE server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
