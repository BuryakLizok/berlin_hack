import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Existing process settings take precedence. Node keeps values from the first file.
export function loadEnvironment() {
  for (const name of ['.env.local', '.env']) {
    const path = fileURLToPath(new URL('../' + name, import.meta.url));
    if (existsSync(path)) process.loadEnvFile(path);
  }
}
