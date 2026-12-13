import { execFileSync } from 'node:child_process';

export function verifyTarballContents(tgzPath, pkg) {
    const listing = execFileSync(
        process.platform === 'win32' ? String.raw`C:\Windows\System32\tar.exe` : '/usr/bin/tar',
        ['-tf', tgzPath],
        { encoding: 'utf8' },
    )
        .trim()
        .split('\n')
        .filter(Boolean);

    const required = new Set(['package/package.json', 'package/README.md', 'package/LICENSE']);

    const addPackagePath = (relativePath) => {
        if (!relativePath) {
            return;
        }
        required.add(`package/${relativePath.replace(/^\.\//, '')}`);
    };

    addPackagePath(pkg.main);
    addPackagePath(pkg.types);

    for (const exportEntry of Object.values(pkg.exports || {})) {
        if (typeof exportEntry !== 'object' || exportEntry === null) {
            continue;
        }
        addPackagePath(exportEntry.import);
        addPackagePath(exportEntry.types);
    }

    for (const requiredPath of required) {
        if (!listing.includes(requiredPath)) {
            throw new Error(`smoke-package: tarball missing required path ${requiredPath}`);
        }
    }

    const forbiddenPatterns = [
        /^package\/tests\//,
        /^package\/coverage\//,
        /^package\/node_modules\//,
        /^package\/\.env/,
        /^package\/src\//,
        /^package\/scripts\//,
        /^package\/\.github\//,
        /README\.standalone\.md$/,
        /^package\/prompts\//,
        /\/PROMPT_LOG(\.|$)/,
    ];

    for (const entry of listing) {
        if (forbiddenPatterns.some((pattern) => pattern.test(entry))) {
            throw new Error(`smoke-package: tarball contains unwanted path ${entry}`);
        }
    }

    console.log(`tarball contents audit OK (${listing.length} paths)`);
}
