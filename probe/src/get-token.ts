import { loadConfig } from './config.js';
import { runInteractivePkce } from './auth.js';

async function main(): Promise<void> {
  const config = await loadConfig();
  const refreshToken = await runInteractivePkce(config);
  console.log(`Refresh token written to ${config.envPath}`);
  console.log(`Token prefix: ${refreshToken.slice(0, 8)}...`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
