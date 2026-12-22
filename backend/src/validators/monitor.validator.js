import { z } from 'zod';

const hours = z.coerce
  .number()
  .pipe(z.union([z.literal(1), z.literal(3), z.literal(24)]))
  .default(3);

export const RangeQuery = z.object({ hours });
export const AreaParams = z.object({ id: z.string().min(1).max(50) });
