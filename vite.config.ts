import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';

const BANK = fileURLToPath(new URL('./src/audio/sounds.json', import.meta.url));

/**
 * The sound lab (/sound-lab.html, dev server only: docs/SOUND.md) reads and saves the game's sounds here:
 * GET /__sound-lab/bank gives src/audio/sounds.json; POST writes it (and the game reloads with the new sounds).
 */
function soundLab(): Plugin {
  return {
    name: 'sound-lab',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__sound-lab/bank', (req, res) => {
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(readFileSync(BANK, 'utf8'));
          return;
        }
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            JSON.parse(body); // (only ever write something the game can read)
            writeFileSync(BANK, body);
            res.end('saved');
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e));
          }
        });
      });
    },
  };
}

// Relative asset paths so the build works from any sub-path (e.g. GitHub Pages at /asteroids-2000/).
export default defineConfig({
  base: './',
  plugins: [soundLab()],
});
