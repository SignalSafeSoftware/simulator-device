import assert from 'node:assert/strict';
import { test } from 'node:test';
import configuration from '../vitest.config.ts';
import gallery from '../gallery/vite.config.ts';
import example from '../docs/examples/local-apps/vite.config.ts';

test('coverage owns every authored runtime, tool and example, and previews remain loopback-only', () => {
    assert.equal(configuration.test.environment, 'jsdom');
    assert.equal(configuration.test.coverage.provider, 'v8');
    assert.deepEqual(configuration.test.coverage.thresholds, {
        perFile: true,
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
    });
    for (const source of [
        'src/**',
        'scripts/*.mjs',
        'gallery/**/*.{ts,tsx}',
        'docs/examples/local-apps/**/*.{ts,tsx}',
    ])
        assert.ok(configuration.test.coverage.include.includes(source));
    assert.ok(configuration.test.coverage.reporter.includes('lcov'));
    assert.ok(configuration.resolve.dedupe.includes('react'));
    assert.ok(
        configuration.resolve.alias[0].find.test(
            '@signalsafe/simulator-device/apps/SimulatorDeviceApps',
        ),
    );
    assert.equal(gallery.server.host, '127.0.0.1');
    assert.equal(gallery.server.strictPort, true);
    assert.equal(gallery.build.outDir, '../gallery-dist');
    assert.equal(example.base, './');
});
