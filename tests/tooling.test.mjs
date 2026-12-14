// @vitest-environment node
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
    files: new Map(),
    entries: [],
    removed: vi.fn(),
    written: vi.fn(),
}));
vi.mock('node:fs', () => ({
    readFileSync: vi.fn((file) => {
        if (!state.files.has(String(file))) throw new Error(`Unexpected fixture read: ${file}`);
        return state.files.get(String(file));
    }),
    readdirSync: vi.fn(() => state.entries),
    rmSync: state.removed,
    writeFileSync: state.written,
}));

const root = resolve(import.meta.dirname, '..');
const artifact = 'vendor/npm/package.tgz';
const load = (name) => import(`../scripts/${name}.mjs`);
const manifest = (value) => state.files.set(resolve(root, 'package.json'), JSON.stringify(value));

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    state.files.clear();
    state.entries = [];
});

describe('production build and validation tools', () => {
    it('cleans obsolete build outputs from the owning package', async () => {
        await load('clean-dist');
        expect(state.removed).toHaveBeenCalledWith(resolve(root, 'dist'), {
            recursive: true,
            force: true,
        });
    });

    it('verifies registered artifact bytes and accepts a registry-only release', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            manifest({ name: 'fixture', dependencies: { package: '^1.0.0' } });
            await load('check-package-artifacts');
            expect(log).toHaveBeenLastCalledWith('Verified 0 local artifacts for fixture.');
            vi.resetModules();
            const contents = 'sealed package bytes';
            manifest({ name: 'fixture', dependencies: { package: `file:${artifact}` } });
            state.files.set(resolve(root, artifact), contents);
            state.files.set(
                resolve(root, 'vendor/npm/manifest.json'),
                JSON.stringify({ [artifact]: createHash('sha256').update(contents).digest('hex') }),
            );
            await load('check-package-artifacts');
            expect(log).toHaveBeenLastCalledWith('Verified 1 local artifacts for fixture.');
        } finally {
            log.mockRestore();
        }
    });

    it.each(['unmanaged', 'changed', 'stale', 'release'])(
        'rejects %s local artifact states',
        async (condition) => {
            manifest({ name: 'fixture', dependencies: { package: `file:${artifact}` } });
            state.files.set(resolve(root, artifact), 'changed bytes');
            state.files.set(
                resolve(root, 'vendor/npm/manifest.json'),
                JSON.stringify({ [artifact]: 'invalid hash' }),
            );
            if (condition === 'unmanaged') {
                manifest({ dependencies: { package: 'file:outside/package.tgz' } });
            }
            if (condition === 'stale') {
                const hash = createHash('sha256').update('changed bytes').digest('hex');
                state.files.set(
                    resolve(root, 'vendor/npm/manifest.json'),
                    JSON.stringify({ [artifact]: hash, 'vendor/npm/stale.tgz': hash }),
                );
            }
            const original = process.argv;
            if (condition === 'release') process.argv = [...original, '--release'];
            try {
                await expect(load('check-package-artifacts')).rejects.toThrow();
            } finally {
                process.argv = original;
            }
        },
    );

    it('rejects local release lock resolutions while allowing a registry-only lock', async () => {
        const original = process.argv;
        manifest({ name: 'fixture', dependencies: {} });
        process.argv = [...original, '--release'];
        try {
            state.files.set(
                resolve(root, 'yarn.lock'),
                'package:\n  resolved "https://registry.npmjs.org/package/-/package-1.0.0.tgz"',
            );
            await load('check-package-artifacts');
            vi.resetModules();
            state.files.set(
                resolve(root, 'yarn.lock'),
                'package:\n  resolved "file:vendor/npm/package.tgz"',
            );
            await expect(load('check-package-artifacts')).rejects.toThrow(
                'Release lockfile must resolve registry artifacts',
            );
        } finally {
            process.argv = original;
        }
    });

    it('checks actual module owners and rejects forwarding, barrels and invalid imports', async () => {
        manifest({ name: '@signalsafe/simulator-core' });
        state.entries = ['valid.ts', 'owner.ts'];
        state.files.set(resolve(root, 'src/valid.ts'), "import { x } from './owner.js';");
        state.files.set(resolve(root, 'src/owner.ts'), 'export const x = 1;');
        await load('check-module-boundaries');
        vi.resetModules();
        manifest({ name: '@signalsafe/simulator-react' });
        state.entries = ['index.ts', 'apps/local.tsx', 'bad.ts'];
        state.files.set(resolve(root, 'src/index.ts'), 'export const x = 1;');
        state.files.set(resolve(root, 'src/apps/local.tsx'), 'export const app = 1;');
        state.files.set(
            resolve(root, 'src/bad.ts'),
            "export { x } from './index.js';\nimport './missing.js';\nimport 'external';\nimport '@signalsafe/simulator-react';\nimport '@signalsafe/simulator-react/view';",
        );
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const code = process.exitCode;
        try {
            await load('check-module-boundaries');
            expect(process.exitCode).toBe(1);
            const message = error.mock.calls.flat().join('\n');
            for (const expected of [
                'forwarding exports',
                'barrel files',
                'feature directory',
                'unresolved source import',
                'owners directly',
                'public package entry',
            ]) {
                expect(message).toContain(expected);
            }
        } finally {
            process.exitCode = code;
            error.mockRestore();
        }
    });
});
