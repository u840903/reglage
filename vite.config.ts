import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: 'src/index.ts',
        color: 'src/color.ts',
        icon: 'src/icon.ts',
        sequence: 'src/sequence.ts',
        audio: 'src/audio.ts',
      },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
    rolldownOptions: {
      external: [/^culori(\/|$)/],
    },
    minify: false,
    emptyOutDir: true,
  },
});
