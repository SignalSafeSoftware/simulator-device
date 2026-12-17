import {
    MockPageLinkContext,
    MockPageLinks,
} from '@signalsafe/simulator-react/contract/MockPageLinks';
import { memo, useContext, useState } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { emptySimulatorStore } from '@signalsafe/simulator-core/apps/contracts';
import type { DeviceStore } from '@signalsafe/simulator-core/apps/store';
import { useSimulatorAppsHost } from '@signalsafe/simulator-react/apps/shared/SimulatorAppsHost';
import { SimulatorDeviceApps } from '../src/apps/SimulatorDeviceApps.js';
import { SimulatorDeviceAppsProvider } from '../src/apps/SimulatorDeviceAppsProvider.js';
import { SimulatorCallBoundary } from '../src/runtime/SimulatorCallBoundary.js';
import { buildState } from './support/sessionFixtures.js';

function store(): DeviceStore {
    return {
        data: emptySimulatorStore(),
        error: '',
        busy: false,
        reload: vi.fn(async () => {}),
        get: async () => null,
        page: async () => ({ records: [], total: 0, revision: 0 }),
        save: async () => true,
        put: async () => true,
        remove: async () => true,
        folder: async () => true,
        restore: async () => true,
        exportBackup: async () => emptySimulatorStore(),
    };
}
function setup(data = store(), state = buildState()) {
    return {
        store: data,
        state,
        dispatch: vi.fn(),
        openSettings: vi.fn(),
        onUnlock: vi.fn(),
        onLock: vi.fn(),
        unlocked: true,
        children: <p>Host phone</p>,
    };
}
it('preserves the mounted draft while a call obscures the app', () => {
    function Draft() {
        const [text, setText] = useState('');
        return (
            <input
                aria-label='Draft'
                value={text}
                onChange={(event) => setText(event.target.value)}
            />
        );
    }
    const view = render(
        <SimulatorCallBoundary active={false} call={<p>Call</p>}>
            <Draft />
        </SimulatorCallBoundary>,
    );
    fireEvent.change(view.getByLabelText('Draft'), { target: { value: 'Unsaved' } });
    view.rerender(
        <SimulatorCallBoundary active call={<p>Call</p>}>
            <Draft />
        </SimulatorCallBoundary>,
    );
    expect(view.getByLabelText('Draft').closest('[hidden]')).not.toBeNull();
    expect(view.getByText('Call')).toBeInstanceOf(HTMLElement);
    view.rerender(
        <SimulatorCallBoundary active={false} call={<p>Call</p>}>
            <Draft />
        </SimulatorCallBoundary>,
    );
    const draft = view.getByLabelText('Draft');
    if (!(draft instanceof HTMLInputElement)) throw new Error('Expected a draft input.');
    expect(draft.value).toBe('Unsaved');
    expect(view.queryByText('Call')).toBeNull();
});
it('exposes loading and failed-read recovery before any app can open', () => {
    const data = store();
    data.data = null;
    const props = setup(data);
    const view = render(<SimulatorDeviceApps {...props} />);
    expect(view.getByText('Loading simulated device…')).toBeInstanceOf(HTMLElement);
    fireEvent.click(view.getByRole('button', { name: 'Retry' }));
    expect(data.reload).toHaveBeenCalledOnce();
    data.error = 'Read failed';
    view.rerender(<SimulatorDeviceApps {...props} />);
    expect(view.getByText('Read failed')).toBeInstanceOf(HTMLElement);
});
it('routes home tiles, settings, primary navigation and local app back actions', async () => {
    const props = setup();
    const view = render(<SimulatorDeviceApps {...props} homeHeader={<p>Host clock</p>} />);
    expect(view.getByText('Host clock')).toBeInstanceOf(HTMLElement);
    expect(view.queryByRole('button', { name: 'Lock device' })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Settings' }));
    expect(props.openSettings).toHaveBeenCalledOnce();
    fireEvent.click(view.getByRole('button', { name: 'Vault' }));
    await view.findByRole('button', { name: /Unfiled/ });
    fireEvent.click(view.getByRole('button', { name: 'Back' }));
    fireEvent.click(view.getByRole('button', { name: 'Photos' }));
    await view.findByText('No photos saved.');
    fireEvent.click(view.getByRole('button', { name: 'Back' }));
    fireEvent.click(view.getByRole('button', { name: 'Phone' }));
    expect(props.dispatch).toHaveBeenCalled();
});
it('keeps lock and persistence errors at the composition boundary', () => {
    const data = store();
    data.data = {
        ...emptySimulatorStore(),
        lock: { salt: 'a'.repeat(32), digest: 'b'.repeat(64) },
    };
    data.error = 'Save failed';
    const props = setup(data);
    const view = render(<SimulatorDeviceApps {...props} />);
    fireEvent.click(view.getByRole('button', { name: 'Lock device' }));
    expect(props.onLock).toHaveBeenCalledOnce();
    fireEvent.click(view.getByRole('button', { name: 'Reload saved state' }));
    expect(data.reload).toHaveBeenCalledOnce();
    view.rerender(<SimulatorDeviceApps {...props} unlocked={false} />);
    expect(view.getByRole('heading', { name: 'Device locked' })).toBeInstanceOf(HTMLElement);
});
it('supports the default mailbox, a host mailbox and host decoration', () => {
    const props = setup(store(), buildState({ activeApp: 'email' }));
    const view = render(<SimulatorDeviceApps {...props} />);
    fireEvent.click(view.getByRole('button', { name: 'Back' }));
    expect(props.dispatch).toHaveBeenCalledWith({ type: 'SWITCH_APP', app: 'home' });
    props.dispatch.mockClear();
    view.rerender(
        <SimulatorDeviceApps
            {...props}
            decorate={(content) => <aside>{content}</aside>}
            renderMailbox={(back) => <button onClick={back}>Host mailbox back</button>}
        />,
    );
    expect(view.getByRole('button', { name: 'Host mailbox back' }).closest('aside')).not.toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Host mailbox back' }));
    expect(props.dispatch).toHaveBeenCalledWith({ type: 'SWITCH_APP', app: 'home' });
    view.rerender(<SimulatorDeviceApps {...props} state={buildState({ activeApp: 'phone' })} />);
    expect(view.getByText('Host phone')).toBeInstanceOf(HTMLElement);
    view.rerender(
        <SimulatorDeviceApps
            {...props}
            state={buildState({ activeApp: 'home', home: { screen: 'settings' } })}
        />,
    );
    expect(view.getByText('Host phone')).toBeInstanceOf(HTMLElement);
});
it('provides Internet composition and preserves host overrides in the shell provider', () => {
    const props = setup(store(), buildState({ activeApp: 'internet' }));
    const view = render(<SimulatorDeviceApps {...props} browserThemeCss='body { color: blue; }' />);
    expect(view.getByRole('heading', { name: 'Internet' })).toBeInstanceOf(HTMLElement);
    function Probe() {
        const { Shell, formatDate } = useSimulatorAppsHost();
        return (
            <Shell nav={<p>Host nav</p>}>
                <p>{formatDate(new Date(0))}</p>
            </Shell>
        );
    }
    view.rerender(
        <SimulatorDeviceAppsProvider value={{ formatDate: () => 'Host date' }}>
            <Probe />
        </SimulatorDeviceAppsProvider>,
    );
    expect(view.getByText('Host date')).toBeInstanceOf(HTMLElement);
    expect(view.getByText('Host nav')).toBeInstanceOf(HTMLElement);
});

it('supports host-controlled Home app navigation without forking screens', () => {
    const props = setup();
    const change = vi.fn();
    const view = render(
        <SimulatorDeviceApps {...props} homePage='photos' onHomePageChange={change} />,
    );
    expect(view.getByRole('heading', { name: 'Photos' })).toBeTruthy();
    view.rerender(<SimulatorDeviceApps {...props} homePage={null} onHomePageChange={change} />);
    fireEvent.click(view.getByRole('button', { name: 'Vault' }));
    expect(change).toHaveBeenCalledWith('vault');
    view.rerender(<SimulatorDeviceApps {...props} homePage='vault' onHomePageChange={change} />);
    expect(view.getByRole('heading', { name: 'Vault folders' })).toBeTruthy();
});

it.each([
    ['compose', 'New email'],
    ['trash', 'Trash'],
    ['outbox', 'Sent'],
] as const)('initializes the shared mailbox from the %s session route', (route, title) => {
    const props = setup();
    props.state.view.activeApp = 'email';
    props.state.view.email.screen = route;
    const view = render(<SimulatorDeviceApps {...props} />);
    expect(view.getAllByText(title).length).toBeGreaterThan(0);
    expect(view.container.querySelector('.prototype-mail-folders')).toBeNull();
});

it('routes included mailbox body links through device navigation and leaves unknown URLs inert', () => {
    const state = buildState({ activeApp: 'email', showPrimaryMenu: false });
    state.payload.browser = {
        defaultPageId: 'included',
        pages: [
            {
                id: 'included',
                title: 'Included',
                url: 'https://mock.test/included',
                layout: 'html',
                content: '<h1>Included</h1>',
            },
        ],
    };
    const props = setup(store(), state);
    const view = render(
        <SimulatorDeviceApps
            {...props}
            renderMailbox={() => (
                <MockPageLinks text='Open https://mock.test/included or unavailable https://other.test/missing' />
            )}
        />,
    );
    fireEvent.click(view.getByRole('button', { name: 'https://mock.test/included' }));
    expect(props.dispatch).toHaveBeenCalledWith({
        type: 'SIMULATOR_ACTION',
        action: { type: 'click_link', href: 'https://mock.test/included', pageId: 'included' },
    });
    expect(view.queryByRole('button', { name: 'https://other.test/missing' })).toBeNull();
    expect(view.queryByRole('link')).toBeNull();
});

it('keeps mailbox link consumers stable across unrelated updates and refreshes their Page and dispatch owners', () => {
    const state = buildState({ activeApp: 'email', showPrimaryMenu: false });
    const first = {
        id: 'first',
        title: 'First',
        url: 'https://mock.test/first',
        layout: 'content' as const,
    };
    const second = {
        id: 'second',
        title: 'Second',
        url: 'https://mock.test/second',
        layout: 'content' as const,
    };
    state.payload.browser = { pages: [first], defaultPageId: first.id };
    const props = setup(store(), state),
        observed = vi.fn();
    const Mailbox = memo(function Mailbox() {
        const links = useContext(MockPageLinkContext);
        observed(links);
        return <MockPageLinks text='https://mock.test/first https://mock.test/second' />;
    });
    const renderMailbox = () => <Mailbox />;
    const view = render(<SimulatorDeviceApps {...props} renderMailbox={renderMailbox} />);
    expect(observed).toHaveBeenCalledOnce();
    view.rerender(
        <SimulatorDeviceApps
            {...props}
            state={{ ...state, payload: { ...state.payload } }}
            renderMailbox={renderMailbox}
        />,
    );
    expect(observed).toHaveBeenCalledOnce();
    fireEvent.click(view.getByRole('button', { name: first.url }));
    expect(props.dispatch).toHaveBeenCalledOnce();
    const updatedState = {
        ...state,
        payload: { ...state.payload, browser: { pages: [second], defaultPageId: second.id } },
    };
    view.rerender(
        <SimulatorDeviceApps {...props} state={updatedState} renderMailbox={renderMailbox} />,
    );
    expect(view.queryByRole('button', { name: first.url })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: second.url }));
    expect(props.dispatch).toHaveBeenCalledTimes(2);
    const dispatch = vi.fn();
    view.rerender(
        <SimulatorDeviceApps
            {...props}
            state={updatedState}
            dispatch={dispatch}
            renderMailbox={renderMailbox}
        />,
    );
    fireEvent.click(view.getByRole('button', { name: second.url }));
    expect(dispatch).toHaveBeenCalledWith({
        type: 'SIMULATOR_ACTION',
        action: { type: 'click_link', href: second.url, pageId: second.id },
    });
    expect(props.dispatch).toHaveBeenCalledTimes(2);
});
