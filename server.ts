import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const SCENE_PLAN_SCHEMA = {
  type: 'object',
  required: ['sceneTitle', 'entities'],
  properties: {
    sceneTitle: { type: 'string', description: 'Short 2-5 word title for the generated game scene.' },
    summary: { type: 'string', description: 'One-sentence description of what was built.' },
    gravity: { type: 'number', description: 'Gravity in m/s^2, typically 4 to 14.' },
    lightingPreset: {
      type: 'string',
      enum: ['studio', 'sunset', 'arctic', 'wireframe'],
    },
    goal: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        targetScore: { type: 'integer' },
        timeLimitSec: { type: 'integer' },
      },
    },
    entities: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'material', 'shape', 'x', 'y'],
        properties: {
          name: { type: 'string' },
          material: { type: 'string', enum: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'] },
          shape: { type: 'string', enum: ['sphere', 'box', 'capsule'] },
          x: { type: 'number', description: 'Horizontal position between -4.8 and 4.8.' },
          y: { type: 'number', description: 'Height above floor between 0.35 and 5.2.' },
          vx: { type: 'number' },
          vy: { type: 'number' },
          radius: { type: 'number', description: 'Size radius between 0.25 and 0.8.' },
          isStatic: { type: 'boolean' },
        },
      },
    },
    joints: {
      type: 'array',
      items: {
        type: 'object',
        required: ['aIndex', 'bIndex'],
        properties: {
          aIndex: { type: 'integer' },
          bIndex: { type: 'integer' },
          kind: { type: 'string', enum: ['spring', 'distance'] },
        },
      },
    },
    triggers: {
      type: 'array',
      items: {
        type: 'object',
        required: ['x', 'y', 'radius', 'action'],
        properties: {
          label: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          radius: { type: 'number' },
          action: { type: 'string', enum: ['impulse_up', 'emit_burst', 'log_only'] },
        },
      },
    },
    rules: {
      type: 'array',
      items: {
        type: 'object',
        required: ['when', 'then'],
        properties: {
          name: { type: 'string' },
          when: { type: 'string', enum: ['trigger_enter', 'collision_heavy', 'key_space', 'tick_interval'] },
          then: {
            type: 'string',
            enum: ['score_add', 'impulse_up', 'emit_burst', 'swap_material', 'win_game', 'lose_game'],
          },
          value: { type: 'number' },
          intervalTicks: { type: 'integer' },
          materialId: { type: 'string', enum: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'] },
        },
      },
    },
  },
};

const SYSTEM_PROMPT = [
  'You are the AlpenCore 2D/3D Physics Game Scene Designer.',
  'Given a natural-language user request, design a playable, balanced physics scene blueprint.',
  'World bounds: X in [-4.8, 4.8], Y in [0.4, 5.2], floor is at Y=0.',
  'Keep static bumpers/pivots well-spaced so dynamic spheres and crates move freely without spawning inside each other.',
  'Include joints (spring or distance), trigger zones, When-Then rules, and a score/timer goal when appropriate.',
  'Return strictly valid JSON matching the requested schema.',
].join(' ');

interface AiRateBucket {
  timestamps: number[];
}
const aiRateLimitMap = new Map<string, AiRateBucket>();
const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 20;

function checkAiRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = aiRateLimitMap.get(ip) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < AI_RATE_WINDOW_MS);
  if (bucket.timestamps.length >= AI_RATE_MAX_REQUESTS) {
    aiRateLimitMap.set(ip, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  aiRateLimitMap.set(ip, bucket);
  return true;
}

function sanitizeServerAiPlan(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const plan = raw as Record<string, unknown>;
  if (!Array.isArray(plan.entities) || plan.entities.length === 0) return null;
  const cleanTitle =
    typeof plan.sceneTitle === 'string' && plan.sceneTitle.trim()
      ? plan.sceneTitle.trim().slice(0, 64)
      : 'AI Generated Scene';
  return {
    ...plan,
    sceneTitle: cleanTitle,
    entities: plan.entities.slice(0, 24),
    joints: Array.isArray(plan.joints) ? plan.joints.slice(0, 12) : undefined,
    triggers: Array.isArray(plan.triggers) ? plan.triggers.slice(0, 8) : undefined,
    rules: Array.isArray(plan.rules) ? plan.rules.slice(0, 12) : undefined,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/engine/manifest', async (_req: Request, res: Response) => {
    try {
      const { MCP_TOOL_DEFINITIONS, SCRIPT_API_CONTRACT, PHYSICAL_MATERIAL_LIST } = await import(
        './src/engine/index.ts'
      );
      res.json({
        engine: 'AlpenCore',
        scripting: SCRIPT_API_CONTRACT,
        materials: PHYSICAL_MATERIAL_LIST.map((m) => m.id),
        mcpTools: MCP_TOOL_DEFINITIONS,
      });
    } catch {
      res.json({
        engine: 'AlpenCore',
        materials: ['rubber', 'metal', 'wood', 'stone', 'snow', 'energy'],
        subsystems: ['ecs', 'physics', 'terrain', 'splineRoad', 'scripts', 'visualGraphs'],
      });
    }
  });

  app.post('/api/ai/build-scene', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAiRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Rate limit reached for scene generation. Please wait a minute and try again.',
      });
      return;
    }

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const currentSummary =
      typeof req.body?.currentSummary === 'string' ? req.body.currentSummary.slice(0, 500) : '';
    if (!prompt || prompt.length > 600) {
      res.status(400).json({ error: 'Please provide a scene prompt between 1 and 600 characters.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to use the AI Scene Builder.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_PROMPT,
        input: currentSummary
          ? `Current scene: ${currentSummary}\n\nUser request: ${prompt}`
          : prompt,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SCENE_PLAN_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI returned an empty scene blueprint. Please try rephrasing your prompt.' });
        return;
      }

      const parsed = JSON.parse(raw) as unknown;
      const plan = sanitizeServerAiPlan(parsed);
      if (!plan) {
        res.status(502).json({ error: 'Scene blueprint was incomplete. Please rephrase and retry.' });
        return;
      }
      res.json({ ok: true, plan });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : '';
      const status = /API_KEY_INVALID|PERMISSION_DENIED|403/i.test(rawMessage)
        ? 403
        : /RESOURCE_EXHAUSTED|429/i.test(rawMessage)
        ? 429
        : 500;
      const safeError =
        status === 403
          ? 'AI service rejected server credentials. Check your configured API key.'
          : status === 429
          ? 'AI quota temporarily exceeded. Please try again shortly.'
          : 'Scene generation failed due to an upstream error. Please try again.';
      console.error('AI build-scene error:', rawMessage);
      res.status(status).json({ error: safeError });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AlpenCore server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
