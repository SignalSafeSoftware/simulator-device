import assert from 'node:assert/strict';
import { useContext, type ComponentProps, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SimulatorDeviceApps } from '../src/apps/SimulatorDeviceApps';
import type { SimulatorCallBoundary } from '../src/runtime/SimulatorCallBoundary';
import type SimulatorPhoneDevice from '../src/phone/SimulatorPhoneDevice';
import type PhoneCallView from '@signalsafe/simulator-react/views/phone/PhoneCallView';
import type ContactDetailActions from '@signalsafe/simulator-react/views/contacts/ContactDetailActions';
import type RegionalSettings from '@signalsafe/simulator-react/apps/settings/RegionalSettings';
import type { DemoContact } from '../docs/examples/local-apps/demoContacts';
import { DemoContactsContext } from '../docs/examples/local-apps/demoContactsScreen';
import { SimulatorDispatchActionType } from '@signalsafe/simulator-react/state/simulatorDispatchActions';

const capture = vi.hoisted(() => ({
    element: undefined as ReactNode,
    apps: undefined as ComponentProps<typeof SimulatorDeviceApps> | undefined,
    boundary: undefined as ComponentProps<typeof SimulatorCallBoundary> | undefined,
    phone: undefined as ComponentProps<typeof SimulatorPhoneDevice> | undefined,
    call: undefined as ComponentProps<typeof PhoneCallView> | undefined,
    actions: undefined as ComponentProps<typeof ContactDetailActions> | undefined,
    regional: undefined as ComponentProps<typeof RegionalSettings> | undefined,
    contacts: undefined as
        | {
              editing: DemoContact | undefined;
              save: (contact: DemoContact) => void;
              close: () => void;
          }
        | null
        | undefined,
}));
vi.mock('react-dom/client', () => ({
    createRoot: () => ({
        render: (element: ReactNode) => {
            capture.element = element;
        },
    }),
}));
vi.mock('@signalsafe/simulator-device/apps/SimulatorDeviceApps', () => ({
    SimulatorDeviceApps: (props: ComponentProps<typeof SimulatorDeviceApps>) => {
        capture.apps = props;
        return (
            <>
                {props.settings?.regional}
                {props.children}
            </>
        );
    },
}));
vi.mock('@signalsafe/simulator-device/runtime/SimulatorCallBoundary', () => ({
    SimulatorCallBoundary: (props: ComponentProps<typeof SimulatorCallBoundary>) => {
        capture.boundary = props;
        return (
            <>
                {props.call}
                {props.children}
            </>
        );
    },
}));
vi.mock('@signalsafe/simulator-device/phone/SimulatorPhoneShell', () => ({
    default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@signalsafe/simulator-device/phone/SimulatorPhoneDevice', () => ({
    default: function ExamplePhoneProbe(props: ComponentProps<typeof SimulatorPhoneDevice>) {
        capture.phone = props;
        capture.contacts = useContext(DemoContactsContext);
        return props.contactDetail?.renderActions?.({
            contact: { id: 'taylor-example', displayName: 'Taylor Example' },
            onBack: vi.fn(),
            context: {
                state: props.state,
                dispatch: props.dispatch ?? vi.fn(),
                originalContact: { id: 'taylor-example', displayName: 'Taylor Example' },
            },
        });
    },
}));
vi.mock('@signalsafe/simulator-react/views/phone/PhoneCallView', async (original) => ({
    ...(await original<typeof import('@signalsafe/simulator-react/views/phone/PhoneCallView')>()),
    default: (props: ComponentProps<typeof PhoneCallView>) => {
        capture.call = props;
        return <span>Call presentation</span>;
    },
}));
vi.mock('@signalsafe/simulator-react/views/contacts/ContactDetailActions', () => ({
    default: (props: ComponentProps<typeof ContactDetailActions>) => {
        capture.actions = props;
        return <span>Contact actions</span>;
    },
}));
vi.mock('@signalsafe/simulator-react/apps/settings/RegionalSettings', () => ({
    default: (props: ComponentProps<typeof RegionalSettings>) => {
        capture.regional = props;
        return <span>Regional settings</span>;
    },
}));
let version = 0;
async function load() {
    const path = '../docs/examples/local-apps/main.tsx';
    return import(`${path}?test=${version++}`);
}
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('portable local-app example composition', () => {
    it('requires its root before mounting', async () => {
        document.body.innerHTML = '';
        await expect(load()).rejects.toThrow('Demo root missing');
    });
    it('owns demo reset, call state, contact callbacks and user preferences', async () => {
        document.body.innerHTML = '<div id="root"></div>';
        vi.spyOn(Intl.DisplayNames.prototype, 'of').mockImplementation((code) =>
            code === 'US' ? undefined : code,
        );
        await load();
        assert.ok(capture.element);
        render(capture.element);
        expect(screen.getByText('No account or setup required.')).toBeInstanceOf(HTMLElement);
        fireEvent.click(screen.getByRole('button', { name: 'Simulate call overlay' }));
        expect(capture.boundary?.active).toBe(true);
        act(() => capture.call?.onAnswer?.());
        expect(capture.call?.connectedAt).toEqual(expect.any(Number));
        act(() => capture.call?.onMute?.());
        expect(capture.call?.muted).toBe(true);
        act(() => capture.call?.onDigit?.('1'));
        expect(capture.call?.digits).toBe('1');
        act(() => capture.call?.onHangup?.());
        expect(capture.boundary?.active).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Simulate call overlay' }));
        expect(capture.call?.digits).toBe('');
        act(() =>
            capture.phone?.dispatch?.({
                type: SimulatorDispatchActionType.SwitchApp,
                app: 'phone',
            }),
        );
        act(() => capture.actions?.onEdit?.());
        expect(capture.contacts?.editing?.id).toBe('taylor-example');
        act(() => capture.contacts?.close());
        expect(capture.contacts?.editing).toBeUndefined();
        act(() => capture.actions?.onDelete?.());
        act(() => capture.apps?.openSettings?.());
        expect(capture.phone?.state?.view.home.screen).toBe('settings');
        act(() => capture.phone?.dispatch?.({ type: SimulatorDispatchActionType.BackToPrimary }));
        await act(async () => capture.apps?.store.reload());
        act(() => capture.apps?.onLock?.());
        expect(capture.apps?.unlocked).toBe(false);
        act(() => capture.apps?.onUnlock?.());
        expect(capture.apps?.unlocked).toBe(true);
        const appearance = capture.apps?.settings?.appearance;
        assert.ok(appearance);
        act(() => appearance.onApply({ ...appearance.value, background: '#000000' }));
        expect(document.querySelector('.simulator-root')?.getAttribute('style')).toContain(
            '#000000',
        );
        act(() => appearance.onReset?.());
        const regional = capture.regional;
        assert.ok(regional);
        act(() => regional.onSave({ ...regional.value, country: 'GB', timeFormat: '24' }));
        expect(capture.apps?.homeClock?.hour12).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Reset demo' }));
        expect(screen.getByText('Demo reset. Default data restored.')).toBeInstanceOf(HTMLElement);
        expect(capture.boundary?.active).toBe(false);
    });
});
