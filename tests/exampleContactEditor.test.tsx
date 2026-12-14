import assert from 'node:assert/strict';
import type { ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type ContactEditorForm from '@signalsafe/simulator-react/views/contacts/ContactEditorForm';
import {
    DemoContactsContext,
    demoScreenOverrides,
} from '../docs/examples/local-apps/demoContactsScreen';
import { createDemoContactRecords } from '../docs/examples/local-apps/demoContacts';
import { fixture } from '../gallery/fixtures';

const inputs = vi.hoisted(() => ({ name: 'New person', validDetails: true }));
vi.mock('@signalsafe/simulator-react/views/contacts/ContactEditorForm', () => ({
    default: (props: ComponentProps<typeof ContactEditorForm>) => (
        <form onSubmit={props.onSubmit}>
            <input name='name' defaultValue={inputs.name} />
            <input
                name='details'
                defaultValue={
                    inputs.validDetails
                        ? JSON.stringify({
                              phones: [],
                              emails: [],
                              addresses: [],
                              preferredPhone: null,
                              preferredEmail: null,
                              preferredAddress: null,
                          })
                        : '{}'
                }
            />
            <button type='submit'>Submit host form</button>
            <button type='button' onClick={props.onCancel}>
                Cancel host form
            </button>
        </form>
    ),
}));
afterEach(() => {
    cleanup();
    inputs.name = 'New person';
    inputs.validDetails = true;
});
const Editor = demoScreenOverrides.phone?.add_contact;
const props = {
    state: fixture('populated'),
    location: { app: 'phone' as const, screen: 'add_contact', primaryMenu: false },
    dispatch: vi.fn(),
    onBack: vi.fn(),
    renderDefault: () => null,
};

describe('example contact editing is a host adapter', () => {
    it('requires context instead of inventing a second persistence path', () => {
        assert.ok(Editor);
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(() => render(<Editor {...props} />)).toThrow('needs its contacts context');
        } finally {
            error.mockRestore();
        }
    });
    it('creates and edits contact identities using the shared form contract', () => {
        assert.ok(Editor);
        const save = vi.fn();
        const close = vi.fn();
        const first = render(
            <DemoContactsContext.Provider value={{ editing: undefined, save, close }}>
                <Editor {...props} />
            </DemoContactsContext.Provider>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Submit host form' }));
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({ id: expect.any(String), name: 'New person' }),
        );
        expect(close).toHaveBeenCalledOnce();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel host form' }));
        expect(close).toHaveBeenCalledTimes(2);
        first.unmount();
        const editing = createDemoContactRecords()[0];
        assert.ok(editing);
        render(
            <DemoContactsContext.Provider value={{ editing, save, close }}>
                <Editor {...props} />
            </DemoContactsContext.Provider>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Submit host form' }));
        expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ id: editing.id }));
    });
    it('preserves the open form when identity or details are absent', () => {
        assert.ok(Editor);
        inputs.name = '';
        const save = vi.fn();
        const close = vi.fn();
        render(
            <DemoContactsContext.Provider value={{ editing: undefined, save, close }}>
                <Editor {...props} />
            </DemoContactsContext.Provider>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Submit host form' }));
        expect(save).not.toHaveBeenCalled();
        cleanup();
        inputs.name = 'New person';
        inputs.validDetails = false;
        render(
            <DemoContactsContext.Provider value={{ editing: undefined, save, close }}>
                <Editor {...props} />
            </DemoContactsContext.Provider>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Submit host form' }));
        expect(save).not.toHaveBeenCalled();
        expect(close).not.toHaveBeenCalled();
    });
});
