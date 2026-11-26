import { z } from 'zod';
import { generateReportSchema } from './phase7';

export const AI_PROVIDER_KINDS = [
  'deterministic_fallback',
  'ollama_local',
  'openai_compatible',
] as const;

export const updateAiProviderConfigSchema = z
  .object({
    providerKind: z.enum(AI_PROVIDER_KINDS),
    displayName: z.string().min(2).max(160).trim(),
    modelName: z.string().min(1).max(160).trim(),
    endpointUrl: z.string().url().nullable().optional(),
    apiKey: z.string().min(4).max(500).optional(),
    isEnabled: z.boolean().default(true),
    useDeterministicFallback: z.boolean().default(true),
    timeoutMs: z.number().int().min(500).max(60000).default(8000),
    temperature: z.number().min(0).max(1).default(0.1),
  })
  .superRefine((val, ctx) => {
    if (val.providerKind === 'ollama_local') {
      const target = val.endpointUrl ?? 'http://127.0.0.1:11434';
      const isHttpsOrLocal =
        target.startsWith('https://') ||
        target.startsWith('http://127.0.0.1') ||
        target.startsWith('http://localhost');
      if (!isHttpsOrLocal) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endpointUrl'],
          message: 'Ollama endpoint must be local loopback HTTP or HTTPS',
        });
      }
    }
    if (val.providerKind === 'openai_compatible') {
      if (!val.endpointUrl || !val.endpointUrl.startsWith('https://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endpointUrl'],
          message: 'External OpenAI-compatible providers require an HTTPS endpoint URL',
        });
      }
    }
  });

export const runIntelligenceScanSchema = z
  .object({
    branchId: z.string().uuid().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    documentHorizonDays: z.number().int().min(1).max(180).default(60),
    overtimeSpikeMinutesThreshold: z.number().int().min(60).max(720).default(240),
    missedPunchThreshold: z.number().int().min(2).max(30).default(2),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    message: 'startDate must be on or before endDate',
    path: ['endDate'],
  });

export const updateInsightStatusSchema = z.object({
  status: z.enum(['open', 'acknowledged', 'dismissed', 'resolved']),
  resolutionNote: z.string().max(500).trim().optional(),
});

export const sendDocumentRemindersSchema = z.object({
  horizonDays: z.number().int().min(1).max(180).default(30),
  channels: z
    .array(z.enum(['in_app', 'email', 'push', 'whatsapp']))
    .min(1)
    .default(['in_app']),
});

export const askAiAssistantSchema = z
  .object({
    question: z.string().min(2).max(1000).trim(),
    sessionId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    message: 'startDate must be on or before endDate',
    path: ['endDate'],
  });

export const summarizeReportSchema = generateReportSchema;

export type UpdateAiProviderConfigInput = z.infer<typeof updateAiProviderConfigSchema>;
export type RunIntelligenceScanInput = z.infer<typeof runIntelligenceScanSchema>;
export type UpdateInsightStatusInput = z.infer<typeof updateInsightStatusSchema>;
export type SendDocumentRemindersInput = z.infer<typeof sendDocumentRemindersSchema>;
export type AskAiAssistantInput = z.infer<typeof askAiAssistantSchema>;
export type SummarizeReportInput = z.infer<typeof summarizeReportSchema>;
