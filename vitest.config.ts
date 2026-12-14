import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: [
            {
                find: /^@signalsafe\/simulator-device\/(.+)$/,
                replacement: new URL('./src/$1', import.meta.url).pathname,
            },
        ],
        dedupe: [
            'react',
            'react-dom',
            '@signalsafe/simulator-core',
            '@signalsafe/simulator-react',
            '@signalsafe/simulator-theme-bootstrap',
            'lucide-react',
        ],
    },
    test: {
        server: { deps: { inline: [/@signalsafe\//, /lucide-react/] } },
        environment: 'jsdom',
        setupFiles: ['./tests/setup.ts'],
        include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'tests/**/*.test.mjs'],
        coverage: {
            provider: 'v8',
            thresholds: {
                perFile: true,
                statements: 100,
                branches: 100,
                functions: 100,
                lines: 100,
            },
            include: [
                'src/**',
                'scripts/*.mjs',
                'gallery/**/*.{ts,tsx}',
                'docs/examples/local-apps/**/*.{ts,tsx}',
            ],
            exclude: [
                '**/*.d.ts',
                '**/tests/**',
                '**/playwright.config.ts',
                'scripts/*.test.mjs',
                'scripts/smoke-package.mjs',
            ],
            reporter: ['text', 'lcov', 'json'],
            reportsDirectory: 'coverage',
        },
    },
});
