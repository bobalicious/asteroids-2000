import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';

const BANK = fileURLToPath(new URL('./src/audio/sounds.json', import.meta.url));
const FONT = fileURLToPath(new URL('./src/font/font.json', import.meta.url));
const FONT_FILE = fileURLToPath(new URL('./public/fonts/delta-v.otf', import.meta.url));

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

/**
 * The font lab (/font-lab.html, dev server only: docs/FONT.md) saves the font here: POST /__font-lab/font writes
 * src/font/font.json (the parts and characters); POST /__font-lab/otf writes the font file made from it.
 */
function fontLab(): Plugin {
  const body = (req: import('http').IncomingMessage) =>
    new Promise<Buffer>((ok) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => ok(Buffer.concat(parts)));
    });
  return {
    name: 'font-lab',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__font-lab/font', async (req, res) => {
        if (req.method !== 'POST') return void ((res.statusCode = 405), res.end());
        const text = (await body(req)).toString('utf8');
        try {
          JSON.parse(text);
          writeFileSync(FONT, text);
          res.end('saved');
        } catch (e) {
          res.statusCode = 400;
          res.end(String(e));
        }
      });
      server.middlewares.use('/__font-lab/otf', async (req, res) => {
        if (req.method !== 'POST') return void ((res.statusCode = 405), res.end());
        mkdirSync(new URL('./public/fonts/', import.meta.url), { recursive: true });
        writeFileSync(FONT_FILE, await body(req));
        res.end('saved');
      });
    },
  };
}

// Relative asset paths so the build works from any sub-path (e.g. GitHub Pages at /asteroids-2000/).
export default defineConfig({
  base: './',
  plugins: [soundLab(), fontLab()],
});
