// Sends @neondatabase/serverless to the PGlite stand-in (with scripts/ce-test/register.mjs for the "@/…" paths)
import { register } from 'module';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(spec, ctx, next) {
    if (spec === '@neondatabase/serverless') return next(${JSON.stringify(new URL('./neon-pglite.mjs', import.meta.url).href)}, ctx);
    return next(spec, ctx);
  }`));
