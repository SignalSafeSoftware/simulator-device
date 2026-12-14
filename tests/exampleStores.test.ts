import assert from 'node:assert/strict';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryStore, newestFirst } from '../docs/examples/local-apps/memoryStore';
import { createDemoStore } from '../docs/examples/local-apps/demoData';
import {
    createDemoContacts,
    createDemoContactRecords,
    contactFormSource,
    toSessionContact,
} from '../docs/examples/local-apps/demoContacts';
import { createDemoMessages } from '../docs/examples/local-apps/demoMessages';
import { createGalleryStore, fixture } from '../gallery/fixtures';

function first<T>(values: readonly T[]): T {
    const value = values[0];
    assert.ok(value);
    return value;
}

describe('the example host owns disposable data', () => {
    it('provides fresh records, preferred contact values and safe empty contact projections', () => {
        const initial = createDemoStore();
        const second = createDemoStore();
        expect(initial.photos.length).toBeGreaterThan(1);
        expect(initial.mail.length).toBeGreaterThan(1);
        expect(initial.secrets.length).toBeGreaterThan(1);
        initial.photos.splice(0);
        expect(second.photos.length).toBeGreaterThan(1);
        expect(
            createDemoContactRecords([{ id: 'empty', display_name: 'Empty' }])[0]?.details,
        ).toEqual({
            phones: [],
            emails: [],
            addresses: [],
            preferredPhone: null,
            preferredEmail: null,
            preferredAddress: null,
        });
        const records = createDemoContactRecords();
        expect(contactFormSource(undefined)).toBeUndefined();
        expect(contactFormSource(first(records))).toEqual({
            name: first(records).name,
            details: first(records).details,
        });
        const contact = first(records);
        expect(toSessionContact(contact).number).toBe(first(contact.details.phones).value);
        contact.details.preferredPhone = 'missing';
        contact.details.preferredEmail = 'missing';
        expect(toSessionContact(contact).email).toBe(first(contact.details.emails).value);
        contact.details.phones = [];
        contact.details.emails = [];
        expect(toSessionContact(contact).number).toBeUndefined();
        expect(toSessionContact(contact).email).toBeUndefined();
        expect(first(createDemoContacts()).phone_numbers?.length).toBeGreaterThan(0);
        expect(createDemoMessages([], 'missing').thread_detail).toBeNull();
    });

    it('filters, pages, replaces, removes and restores records with revision snapshots', async () => {
        const changed = vi.fn();
        const store = createMemoryStore(changed);
        const snapshot = await store.exportBackup();
        const originalRevision = store.data?.revision ?? 0;
        expect(store.counts?.photos).toBe(snapshot.photos.length);
        expect(await store.get('photos', 'missing')).toBeNull();
        expect(await store.get('photos', first(snapshot.photos).id)).toEqual(
            first(snapshot.photos),
        );
        expect((await store.page('photos', {})).total).toBe(snapshot.photos.length);
        expect((await store.page('photos', { offset: 1, limit: 1 })).records).toHaveLength(1);
        expect((await store.page('mail', { folder: 'not-a-folder' })).total).toBe(0);
        expect(
            (await store.page('mail', { folder: first(snapshot.mail).folder })).total,
        ).toBeGreaterThan(0);
        expect((await store.page('photos', { folder: 'ignored-on-photos' })).total).toBe(
            snapshot.photos.length,
        );
        expect((await store.page('photos', { threadId: 'absent' })).total).toBe(0);
        expect(
            (await store.page('mail', { threadId: first(snapshot.mail).threadId })).total,
        ).toBeGreaterThan(0);
        expect((await store.page('mail', { threadId: 'absent' })).total).toBe(0);
        expect(
            (await store.page('mail', { search: first(snapshot.mail).subject.toUpperCase() }))
                .total,
        ).toBeGreaterThan(0);
        expect((await store.page('mail', { search: 'never-in-demo' })).total).toBe(0);
        const photo = { ...first(snapshot.photos), id: 'new-photo', title: 'Added' };
        expect(await store.put('photos', photo)).toBe(true);
        expect(await store.put('photos', { ...photo, title: 'Replaced' })).toBe(true);
        expect((await store.get('photos', photo.id))?.title).toBe('Replaced');
        expect(await store.remove('photos', photo.id)).toBe(true);
        expect(await store.remove('photos', 'absent')).toBe(true);
        const metadata = store.data;
        assert.ok(metadata);
        await store.save({ ...metadata, identity: 'changed@example.test' });
        expect(store.data?.identity).toBe('changed@example.test');
        await store.folder(first(snapshot.vaultFolders), 'Renamed', 'Unfiled');
        expect((await store.exportBackup()).vaultFolders).toContain('Renamed');
        await store.folder('Renamed', null, 'Unfiled');
        expect((await store.exportBackup()).vaultFolders).not.toContain('Renamed');
        await store.reload();
        expect(changed).toHaveBeenCalled();
        expect(store.data?.revision).toBeGreaterThan(originalRevision);
        await store.restore(snapshot);
        first(snapshot.photos).title = 'External mutation';
        expect((await store.get('photos', first(snapshot.photos).id))?.title).not.toBe(
            'External mutation',
        );
        const current = await store.exportBackup();
        const a = {
            ...first(current.photos),
            id: 'a',
            createdAt: '2026-01-01T00:00:00Z',
            metadata: { ...first(current.photos).metadata, capturedAt: 'invalid' },
        };
        const b = { ...a, id: 'b' };
        expect(newestFirst(a, b)).toBeLessThan(0);
        expect(newestFirst(a, { ...b, createdAt: '2026-02-01T00:00:00Z' })).toBeGreaterThan(0);
        expect(newestFirst(first(current.mail), first(current.mail.slice(1)))).toBe(0);
        const rejecting = createMemoryStore(() => {
            throw new Error('refresh failed');
        });
        await expect(rejecting.reload()).rejects.toThrow('refresh failed');
    });
});

describe('read-only gallery fixtures', () => {
    it('covers populated, empty, loading and disabled scenarios without host persistence', async () => {
        for (const mode of ['populated', 'empty', 'loading', 'disabled', 'error'] as const) {
            const session = fixture(mode);
            expect(session.payload.name).toBe('Synthetic UI gallery');
            const store = createGalleryStore(mode);
            expect(store.busy).toBe(mode === 'disabled');
            await store.reload();
            expect((await store.exportBackup()).version).toBe(1);
            for (const result of [
                store.save(createDemoStore()),
                store.put('photos', first(createDemoStore().photos)),
                store.remove('photos', 'x'),
                store.folder('x', 'y', 'z'),
                store.restore(createDemoStore()),
            ]) {
                expect(await result).toBe(false);
            }
            expect(await store.get('photos', 'missing')).toBeNull();
            if (mode === 'error')
                await expect(store.page('photos', {})).rejects.toThrow(
                    'Synthetic page load failed',
                );
            else if (mode === 'loading')
                expect(
                    await Promise.race([
                        store.page('photos', {}).then(() => 'resolved'),
                        Promise.resolve('pending'),
                    ]),
                ).toBe('pending');
            else if (mode === 'empty') expect((await store.page('photos', {})).total).toBe(0);
            else {
                const photos = await store.page('photos', {});
                expect(photos.total).toBe(1);
                expect(await store.get('photos', first(photos.records).id)).toEqual(
                    first(photos.records),
                );
                expect((await store.page('photos', { offset: 1, limit: 1 })).records).toEqual([]);
                expect((await store.page('photos', { folder: 'missing' })).total).toBe(0);
                expect((await store.page('secrets', { folder: 'Unfiled' })).total).toBe(1);
                expect((await store.page('mail', { folder: 'missing' })).total).toBe(0);
                expect((await store.page('photos', { threadId: 'missing' })).total).toBe(0);
                expect(
                    (await store.page('mail', { threadId: 'gallery-thread', search: 'PREVIEW' }))
                        .total,
                ).toBe(1);
                expect((await store.page('mail', { threadId: 'missing' })).total).toBe(0);
                expect((await store.page('mail', { search: 'missing' })).total).toBe(0);
            }
        }
    });
});
