// @vitest-environment node
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
    manifest: undefined,
    systemArchives: ['/usr/bin/tar'],
    entries: [],
    copied: vi.fn(),
    directories: vi.fn(),
    written: vi.fn(),
    execute: vi.fn(),
}));
vi.mock('node:fs', () => ({
    existsSync: vi.fn((file) =>
        String(file).endsWith('/tar')
            ? state.systemArchives.includes(file)
            : state.manifest !== undefined,
    ),
    readFileSync: vi.fn(() => JSON.stringify(state.manifest)),
    copyFileSync: state.copied,
    mkdirSync: state.directories,
    writeFileSync: state.written,
    readdirSync: vi.fn(() => state.entries),
}));
vi.mock('node:child_process', () => ({ execFileSync: state.execute }));
const originalArguments = process.argv;
const root = resolve(import.meta.dirname, '..');
beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    state.manifest = undefined;
    state.entries = [];
    state.systemArchives = ['/usr/bin/tar'];
});
afterEach(() => {
    process.argv = originalArguments;
    vi.unstubAllEnvs();
});

describe('isolated packed-runtime cohort preparation', () => {
    it('requires both artifact and consumer locations', async () => {
        for (const args of [[], ['/artifacts']]) {
            process.argv = [process.execPath, 'prepare-runtime-consumer.mjs', ...args];
            vi.resetModules();
            await expect(import('../scripts/prepare-runtime-consumer.mjs')).rejects.toThrow(
                'artifact and consumer',
            );
        }
        expect(state.written).not.toHaveBeenCalled();
    });
    it('generates exact file dependencies and override references from tarball manifests', async () => {
        process.argv = [
            process.execPath,
            'prepare-runtime-consumer.mjs',
            '/artifacts',
            '/consumer',
        ];
        state.entries = ['core.tgz', 'tree.tgz', 'release.sha256'];
        state.execute.mockImplementation((_command, args) =>
            JSON.stringify({
                name: args[1].endsWith('/core.tgz')
                    ? '@signalsafe/simulator-core'
                    : '@signalsafe/tree-spec',
            }),
        );
        await import('../scripts/prepare-runtime-consumer.mjs');
        expect(state.execute).toHaveBeenCalledTimes(2);
        expect(state.execute).toHaveBeenCalledWith(
            '/usr/bin/tar',
            ['-xOf', '/artifacts/core.tgz', 'package/package.json'],
            { encoding: 'utf8' },
        );
        expect(state.directories).toHaveBeenCalledWith('/consumer', { recursive: true });
        expect(JSON.parse(state.written.mock.calls[0][1])).toEqual({
            name: 'simulator-runtime-consumer',
            private: true,
            type: 'module',
            dependencies: {
                '@signalsafe/simulator-core': 'file:/artifacts/core.tgz',
                '@signalsafe/tree-spec': 'file:/artifacts/tree.tgz',
            },
            overrides: {
                '@signalsafe/simulator-core': '$@signalsafe/simulator-core',
                '@signalsafe/tree-spec': '$@signalsafe/tree-spec',
            },
        });
    });
    it('requires a destination and copies only allowlisted local artifact bytes', async () => {
        process.argv = [process.execPath, 'copy-runtime-artifacts.mjs'];
        await expect(import('../scripts/copy-runtime-artifacts.mjs')).rejects.toThrow(
            'destination',
        );
        expect(state.directories).not.toHaveBeenCalled();
        process.argv.push('/destination');
        vi.resetModules();
        await import('../scripts/copy-runtime-artifacts.mjs');
        expect(state.copied).not.toHaveBeenCalled();
        state.manifest = { 'vendor/npm/owner.tgz': 'hash', 'vendor/npm/other.tgz': 'other' };
        vi.resetModules();
        await import('../scripts/copy-runtime-artifacts.mjs');
        const target = resolve(
            process.env.RUNNER_TEMP ?? (await import('node:os')).tmpdir(),
            'destination',
        );
        expect(state.copied.mock.calls).toEqual([
            [resolve(root, 'vendor/npm/owner.tgz'), resolve(target, 'owner.tgz')],
            [resolve(root, 'vendor/npm/other.tgz'), resolve(target, 'other.tgz')],
        ]);
    });
    it('keeps runner and operating-system temporary destinations inside their owning roots', async () => {
        process.argv = [process.execPath, 'copy-runtime-artifacts.mjs', '../../destination'];
        vi.stubEnv('RUNNER_TEMP', '/runner-temporary');
        await import('../scripts/copy-runtime-artifacts.mjs');
        expect(state.directories).toHaveBeenLastCalledWith(
            resolve('/runner-temporary', 'destination'),
            {
                recursive: true,
            },
        );
        vi.stubEnv('RUNNER_TEMP', undefined);
        vi.resetModules();
        await import('../scripts/copy-runtime-artifacts.mjs');
        const fallback = resolve((await import('node:os')).tmpdir(), 'destination');
        expect(state.directories).toHaveBeenLastCalledWith(fallback, { recursive: true });
    });
    it('fails closed without a system archive tool and uses the supported fallback path', async () => {
        state.systemArchives = [];
        await expect(import('../scripts/prepare-runtime-consumer.mjs')).rejects.toThrow(
            'tar was not found',
        );
        state.systemArchives = ['/bin/tar'];
        process.argv = [
            process.execPath,
            'prepare-runtime-consumer.mjs',
            '/artifacts',
            '/consumer',
        ];
        vi.resetModules();
        await import('../scripts/prepare-runtime-consumer.mjs');
        expect(state.written).toHaveBeenCalled();
    });
    it('rejects artifact paths outside the declared allowlist directory', async () => {
        process.argv = [process.execPath, 'copy-runtime-artifacts.mjs', 'destination'];
        for (const key of ['vendor/npm', 'vendor/escape.tgz']) {
            state.manifest = { [key]: 'hash' };
            vi.resetModules();
            await expect(import('../scripts/copy-runtime-artifacts.mjs')).rejects.toThrow(
                'outside vendor/npm',
            );
        }
    });
});
