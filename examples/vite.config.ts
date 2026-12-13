import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

// Every example is its own page; the index links to them.
export default defineConfig({
  root,
  build: {
    rolldownOptions: {
      input: {
        index: `${root}index.html`,
        'flow-field': `${root}flow-field/index.html`,
      },
    },
  },
});
