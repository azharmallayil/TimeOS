import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const uuidSchema = z.string().uuid('Invalid UUID format');

export const dateRangeSchema = z.object({
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
}).refine(
  (data) => data.startDate <= data.endDate,
  { message: 'Start date must be before or equal to end date' },
);

export const pdfFilePayloadSchema = z.object({
  fileName: z
    .string()
    .min(5)
    .max(255)
    .trim()
    .regex(/\.pdf$/i, 'Document filename must end with .pdf'),
  mimeType: z.literal('application/pdf').default('application/pdf'),
  contentBase64: z.string().min(12).max(7_500_000),
});

export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export const imageFilePayloadSchema = z.object({
  fileName: z
    .string()
    .min(3)
    .max(255)
    .trim()
    .regex(/\.(png|jpe?g|webp)$/i, 'Logo filename must end with .png, .jpg, .jpeg, or .webp'),
  mimeType: z.enum(IMAGE_MIME_TYPES),
  contentBase64: z.string().min(16).max(3_200_000),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
export type DateRangeInput = z.infer<typeof dateRangeSchema>;
export type PdfFilePayloadInput = z.infer<typeof pdfFilePayloadSchema>;
export type ImageFilePayloadInput = z.infer<typeof imageFilePayloadSchema>;
