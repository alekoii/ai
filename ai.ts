import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env } from '../types/env';
import { authMiddleware } from '../middleware/auth';
import { callAI } from '../services/ai';

/** Strip markdown code fences and parse JSON safely */
function parseAIJson(raw: string): any {
  const cleaned = raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  return JSON.parse(cleaned);
}

const aiRoutes = new Hono<{ Bindings: Env }>()
  .use('/*', authMiddleware)

  // POST /api/ai/reflections — generate reflection questions
  .post('/reflections', zValidator('json', z.object({
    content: z.string().min(1),
  })), async (c) => {
    if (!c.env.OPENROUTER_API_KEY) {
      return c.json({ questions: [] });
    }

    try {
      const { content } = c.req.valid('json');
      const result = await callAI(
        `Based on this journal entry, generate 3 thoughtful reflection questions:\n\n${content}`,
        'You are a compassionate journaling coach. Generate exactly 3 reflection questions as a JSON array of strings. Return JSON only, no markdown fences.',
        { apiKey: c.env.OPENROUTER_API_KEY },
      );
      return c.json({ questions: parseAIJson(result) });
    } catch (err) {
      console.error('AI reflections error:', err);
      return c.json({ questions: [] });
    }
  })

  // POST /api/ai/cbt-analysis
  .post('/cbt-analysis', zValidator('json', z.object({
    content: z.string().min(1),
    feeling: z.string().optional(),
    type: z.enum(['full_analysis', 'thought_challenge', 'behavioral_insights', 'coping_strategies']).optional(),
  })), async (c) => {
    const empty = { thoughtPatterns: [], cognitiveDistortions: [], behavioralInsights: [], copingStrategies: [], challengingQuestions: [], actionSteps: [] };

    if (!c.env.OPENROUTER_API_KEY) {
      return c.json(empty);
    }

    try {
      const { content, feeling, type } = c.req.valid('json');
      const feelingContext = feeling ? `\nThe user is feeling: ${feeling}` : '';
      const typeInstruction = type && type !== 'full_analysis'
        ? `\nFocus specifically on: ${type.replace('_', ' ')}.`
        : '';

      const result = await callAI(
        `Analyze this journal entry using CBT principles:${feelingContext}\n\n${content}`,
        `You are a CBT therapist assistant.${typeInstruction} Return JSON only (no markdown fences) with: { thoughtPatterns: string[], cognitiveDistortions: string[], behavioralInsights: string[], copingStrategies: string[], challengingQuestions: string[], actionSteps: string[] }`,
        { apiKey: c.env.OPENROUTER_API_KEY },
      );
      return c.json(parseAIJson(result));
    } catch (err) {
      console.error('AI CBT analysis error:', err);
      return c.json(empty);
    }
  });

export { aiRoutes };
