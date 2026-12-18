import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    resolve: { dedupe: ['react', 'react-dom'] },
    server: {
        host: '127.0.0.1',
        port: 5176,
        strictPort: true,
        fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] },
    },
    build: {
        rolldownOptions: {
            output: {
                strictExecutionOrder: true,
                codeSplitting: {
                    includeDependenciesRecursively: false,
                    groups: [
                        { name: 'react', test: /node_modules\/(?:react|react-dom|scheduler)\// },
                        { name: 'vendor', test: /node_modules\//, maxSize: 550_000 },
                    ],
                },
            },
        },
        outDir: '../gallery-dist',
        emptyOutDir: true,
    },
});
