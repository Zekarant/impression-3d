import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';

const require = createRequire(import.meta.url);
const firebaseCli = require.resolve('firebase-tools/lib/bin/firebase.js');

// Certains messages de refus manquent dans les ressources de l'émulateur
// en locale française. Fixer la locale de la JVM évite de bloquer ces réponses.
const env = {
  ...process.env,
  JAVA_TOOL_OPTIONS: [process.env.JAVA_TOOL_OPTIONS, '-Duser.language=en -Duser.country=US']
    .filter(Boolean)
    .join(' '),
};

const result = spawnSync(process.execPath, [
  firebaseCli, 'emulators:exec',
  '--only', 'firestore',
  '--project', 'demo-impression-rules',
  'vitest run --config vitest.rules.config.js',
], { env, stdio: 'inherit' });

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
