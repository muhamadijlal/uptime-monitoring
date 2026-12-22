import { ValidationError } from '../errors/index.js';

/** Validates request parts and exposes the parsed values on `req.validated`. */
export const validate = (schemas) => (req, _res, next) => {
  req.validated = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const parsed = schema.safeParse(req[part] ?? {});
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
      throw new ValidationError(`Isian tidak valid: ${fields}`);
    }
    req.validated[part] = parsed.data;
  }
  next();
};
