import assert from 'node:assert/strict';
import type { ComponentProps, ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SimulatorPhoneDeviceProps } from '../src/phone/SimulatorPhoneDevice';
import type { SimulatorDeviceApps } from '../src/apps/SimulatorDeviceApps';
import type { ContactValuesEditor } from '@signalsafe/simulator-react/ui/contacts/ContactValuesEditor';
import type { ContactPhotoControls } from '@signalsafe/simulator-react/ui/contacts/ContactPhotoControls';
import type PhoneContactEditor from '@signalsafe/simulator-react/views/contacts/PhoneContactEditor';
import type RegionalSettings from '@signalsafe/simulator-react/apps/settings/RegionalSettings';
import { SimulatorDispatchActionType } from '@signalsafe/simulator-react/state/simulatorDispatchActions';
import { SimulatorActionType } from '@signalsafe/simulator-react/utils/telemetry/simulatorActionTaxonomy';
import { SimulatorCapabilitiesContext } from '@signalsafe/simulator-react/contract/capabilities';
import { useMessageComposeOptions } from '@signalsafe/simulator-react/contract/messageComposeContract';
import { GalleryControls } from '../gallery/GalleryControls';
import { fixture } from '../gallery/fixtures';

const capture = vi.hoisted(() => ({
    element: undefined as ReactNode,
    phone: undefined as SimulatorPhoneDeviceProps | undefined,
    apps: undefined as Parameters<typeof SimulatorDeviceApps>[0] | undefined,
    values: undefined as ComponentProps<typeof ContactValuesEditor> | undefined,
    photo: undefined as ComponentProps<typeof ContactPhotoControls> | undefined,
    editor: undefined as ComponentProps<typeof PhoneContactEditor> | undefined,
    regional: undefined as ComponentProps<typeof RegionalSettings> | undefined,
}));
vi.mock('react-dom/client', () => ({
    createRoot: () => ({
        render: (element: ReactNode) => {
            capture.element = element;
        },
    }),
}));
vi.mock('../src/phone/SimulatorPhoneDevice', () => ({
    default: function GalleryPhoneProbe(props: SimulatorPhoneDeviceProps) {
        capture.phone = props;
        const compose = useMessageComposeOptions();
        return (
            <button
                onClick={() => {
                    compose?.onChange?.({ phoneNumber: '1', messageBody: 'preview' });
                    compose?.onAccepted?.();
                }}
            >
                Accept preview message
            </button>
        );
    },
}));
vi.mock('../src/apps/SimulatorDeviceApps', () => ({
    SimulatorDeviceApps: (props: Parameters<typeof SimulatorDeviceApps>[0]) => {
        capture.apps = props;
        return props.children;
    },
}));
vi.mock('@signalsafe/simulator-react/ui/contacts/ContactValuesEditor', () => ({
    ContactValuesEditor: (props: ComponentProps<typeof ContactValuesEditor>) => {
        capture.values = props;
        return <span>Contact values</span>;
    },
}));
vi.mock('@signalsafe/simulator-react/ui/contacts/ContactPhotoControls', () => ({
    ContactPhotoControls: (props: ComponentProps<typeof ContactPhotoControls>) => {
        capture.photo = props;
        return <span>Contact photo</span>;
    },
}));
vi.mock('@signalsafe/simulator-react/views/contacts/PhoneContactEditor', () => ({
    default: (props: ComponentProps<typeof PhoneContactEditor>) => {
        capture.editor = props;
        return (
            <form onSubmit={props.onSubmit}>
                {props.identityImage}
                {props.valueFields}
                <button type='submit'>Save preview contact</button>
                <button type='button' onClick={props.onCancel}>
                    Cancel preview contact
                </button>
            </form>
        );
    },
}));
vi.mock('@signalsafe/simulator-react/apps/settings/RegionalSettings', () => ({
    default: (props: ComponentProps<typeof RegionalSettings>) => {
        capture.regional = props;
        return <span>Regional preferences</span>;
    },
}));
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});
let loadId = 0;
async function loadGallery() {
    const path = '../gallery/main.tsx';
    return import(`${path}?case=${loadId++}`);
}
async function mount() {
    document.body.innerHTML = '<div id="root"></div>';
    await loadGallery();
    assert.ok(capture.element);
    return render(capture.element);
}

describe('gallery host composition', () => {
    it('requires an actual root before mounting', async () => {
        document.body.innerHTML = '';
        await expect(loadGallery()).rejects.toThrow('Gallery root missing');
    });
    it('owns synthetic navigation, capabilities, appearance and acceptance callbacks', async () => {
        await mount();
        fireEvent.click(screen.getByRole('button', { name: 'Accept preview message' }));
        expect(screen.getByText('Accepted by this preview only.')).toBeInstanceOf(HTMLElement);
        assert.ok(capture.phone?.dispatch);
        act(() => capture.phone?.dispatch?.({ type: SimulatorDispatchActionType.BackToPrimary }));
        act(() =>
            capture.phone?.dispatch?.({
                type: SimulatorDispatchActionType.SimulatorAction,
                action: { type: SimulatorActionType.AnswerCall },
            }),
        );
        expect(screen.getByText('Preview action: answer_call')).toBeInstanceOf(HTMLElement);
        act(() =>
            capture.phone?.contactDetail?.onSave?.(
                { id: 'x', displayName: 'X' },
                {
                    state: fixture('populated'),
                    dispatch: vi.fn(),
                    originalContact: { id: 'x', displayName: 'X' },
                },
            ),
        );
        expect(screen.getByText('Contact accepted in preview only.')).toBeInstanceOf(HTMLElement);
        await act(async () =>
            capture.phone?.emailCompose?.onSend?.({
                to: 'x@example.test',
                bcc: '',
                subject: 'preview',
                body: 'body',
            }),
        );
        expect(screen.getByText('Email accepted in preview only.')).toBeInstanceOf(HTMLElement);
        for (const label of ['Theme', 'Width', 'Text size'])
            fireEvent.change(screen.getByLabelText(label), {
                target: { value: label === 'Theme' ? 'dark' : label === 'Width' ? '430' : '200' },
            });
        fireEvent.click(screen.getByLabelText('Editable contact details'));
        expect(capture.phone?.contactDetail?.mode).toBe('editable');
        fireEvent.click(screen.getByRole('button', { name: 'Verify contact overlay' }));
        fireEvent.click(screen.getByRole('button', { name: 'Verify contact overlay' }));
        expect(capture.phone?.state?.view.contactsPanelOpen).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Device lock screen' }));
        expect(capture.apps?.unlocked).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Unlock preview' }));
        expect(capture.apps?.unlocked).toBe(true);
        act(() => capture.apps?.onLock?.());
        act(() => capture.apps?.onUnlock?.());
        act(() => capture.apps?.openSettings?.());
        act(() => capture.apps?.dispatch?.({ type: SimulatorDispatchActionType.BackToPrimary }));
        const appearance = capture.apps?.settings?.appearance;
        assert.ok(appearance);
        act(() => appearance.onApply({ ...appearance.value, background: '#000000' }));
        expect(document.querySelector('.simulator-root')?.getAttribute('style')).toContain('--');
        act(() => appearance.onReset?.());
        fireEvent.change(screen.getByLabelText('State'), { target: { value: 'disabled' } });
        fireEvent.change(screen.getByLabelText('State'), { target: { value: 'loading' } });
        fireEvent.change(screen.getByLabelText('State'), { target: { value: 'error' } });
        await expect(
            capture.phone?.emailCompose?.onSend?.({
                to: 'x@example.test',
                bcc: '',
                subject: 'preview',
                body: 'body',
            }),
        ).rejects.toThrow('Synthetic send failure');
        expect(screen.getByRole('alert').textContent).toContain('Synthetic refresh failed');
        fireEvent.change(screen.getByLabelText('Surface'), { target: { value: 'scenario' } });
    });
    it('reuses the shared contact editor controls and delegates save/cancel to its host', async () => {
        await mount();
        const Editor = capture.phone?.screenOverrides?.phone?.add_contact;
        assert.ok(Editor);
        const onBack = vi.fn();
        cleanup();
        const props = {
            state: fixture('populated'),
            dispatch: vi.fn(),
            location: { app: 'phone' as const, screen: 'add_contact', primaryMenu: false },
            onBack,
            renderDefault: () => null,
        };
        render(
            <SimulatorCapabilitiesContext.Provider value={{}}>
                <Editor {...props} />
            </SimulatorCapabilitiesContext.Provider>,
        );
        assert.ok(capture.values);
        assert.ok(capture.photo);
        expect(capture.values.createId?.()).toEqual(expect.any(String));
        act(() => capture.values?.onChange([{ id: 'new', label: 'Work', value: '123' }], 'new'));
        expect(capture.values?.preferredId).toBe('new');
        capture.photo.onSelect?.(new File(['photo'], 'photo.png', { type: 'image/png' }));
        capture.photo.onRemove?.();
        capture.photo.onRestore?.();
        fireEvent.click(screen.getByRole('button', { name: 'Save preview contact' }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel preview contact' }));
        expect(onBack).toHaveBeenCalledTimes(2);
        cleanup();
        render(
            <SimulatorCapabilitiesContext.Provider value={{ changePhoto: { state: 'enabled' } }}>
                <Editor {...props} />
            </SimulatorCapabilitiesContext.Provider>,
        );
        expect(capture.photo?.capability.state).toBe('enabled');
    });
    it('maps all control values and screen actions, rejecting unknown state values', () => {
        const change = vi.fn();
        const navigate = vi.fn();
        render(
            <GalleryControls
                editableContacts={{ value: false, onChange: change }}
                surface={{ value: 'scenario', onChange: change }}
                mode={{ value: 'populated', onChange: change }}
                theme={{ value: 'default', onChange: change }}
                width={{ value: '375', onChange: change }}
                scale={{ value: '100', onChange: change }}
                onVerifyContacts={change}
                onDeviceLock={change}
                onUnlock={change}
                navigate={navigate}
            />,
        );
        for (const button of screen.getAllByRole('button')) fireEvent.click(button);
        expect(navigate).toHaveBeenCalledTimes(17);
        const state = screen.getByLabelText('State');
        const option = document.createElement('option');
        option.value = 'unknown';
        state.append(option);
        fireEvent.change(state, { target: { value: 'unknown' } });
        expect(change).not.toHaveBeenCalledWith('unknown');
    });
});
