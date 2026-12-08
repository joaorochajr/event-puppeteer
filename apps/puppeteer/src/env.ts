import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().url("A url do banco precisa ser válida"),
  BETTER_AUTH_SECRET: z.string().min(10, "A chave secreta deve ter no mínimo 10 caracteres"),
  BETTER_AUTH_URL: z.string().url("A url de auth deve ser válida"),
  // Brevo (transactional email). Without a key, outside production, emails are printed to the console
  BREVO_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().email("EMAIL_FROM precisa ser um email válido").optional(),
  EMAIL_FROM_NAME: z.string().default("Puppeteer"),
  /**
   * Image Screening and storage (ADR 0003): this and the five below are always required.
   * Without them an uploaded Image could be neither screened nor stored, and there is no stand-in.
   */
  SIGHTENGINE_API_USER: z.string().min(1, "Obrigatória: Screening de Images (Sightengine)"),
  SIGHTENGINE_API_SECRET: z.string().min(1, "Obrigatória: Screening de Images (Sightengine)"),
  OPENAI_API_KEY: z.string().min(1, "Obrigatória: segunda opinião do Screening de Images (OpenAI omni-moderation)"),
  CLOUDINARY_CLOUD_NAME: z.string().min(1, "Obrigatória: armazenamento de Images (Cloudinary)"),
  CLOUDINARY_API_KEY: z.string().min(1, "Obrigatória: armazenamento de Images (Cloudinary)"),
  CLOUDINARY_API_SECRET: z.string().min(1, "Obrigatória: armazenamento de Images (Cloudinary)"),
  /**
   * AI review of Events (text and banner) through DeepSeek. Always required: without it an
   * Event could not be reviewed, and there is no stand-in. The model must accept images
   * (`deepseek-flash` does).
   */
  DEEPSEEK_API_KEY: z.string().min(1, "Obrigatória: revisão de eventos por IA (DeepSeek)"),
  DEEPSEEK_MODEL: z.string().min(1).default("deepseek-flash"),
  /** Vercel Blob read-write token: where the update binaries uploaded from the dashboard are stored. Always required. */
  BLOB_READ_WRITE_TOKEN: z.string().min(1, "Obrigatória: armazenamento dos binários de atualização (Vercel Blob)"),
  // Public URL of the frontend: where the verification link lands after confirming
  APP_URL: z.string().url("A url do frontend deve ser válida").default("http://localhost:3000"),
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development')
}).superRefine((env, ctx) => {
  if (env.NODE_ENV === 'production' && !env.BREVO_API_KEY) {
    ctx.addIssue({ code: 'custom', path: ['BREVO_API_KEY'], message: 'Obrigatória em produção (envio do email de verificação)' });
  }
  if (env.BREVO_API_KEY && !env.EMAIL_FROM) {
    ctx.addIssue({ code: 'custom', path: ['EMAIL_FROM'], message: 'Obrigatória junto com BREVO_API_KEY (remetente verificado no Brevo)' });
  }
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Erro de validação nas variáveis de ambiente:', _env.error.format());
  throw new Error('Variáveis de ambiente inválidas');
}

export const env = _env.data;
