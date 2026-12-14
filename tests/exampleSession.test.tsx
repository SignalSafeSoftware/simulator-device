import assert from 'node:assert/strict';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimulatorApp } from '@signalsafe/simulator-core/simulatorApp';
import { SimulatorMessagesScreenId } from '@signalsafe/simulator-core/devicePayload';
import { SimulatorDispatchActionType } from '@signalsafe/simulator-react/state/simulatorDispatchActions';
import { SimulatorActionType } from '@signalsafe/simulator-react/utils/telemetry/simulatorActionTaxonomy';
import {
    RegionalDateFormat,
    RegionalTimeFormat,
    type RegionalPreferences,
} from '@signalsafe/simulator-react/apps/settings/regionalFormats';
import { useDemoSession } from '../docs/examples/local-apps/useDemoSession';
import { createDemoConversations } from '../docs/examples/local-apps/demoMessages';
import { DEMO_CONTACTS } from '../docs/examples/local-apps/demoContacts';

const fixtures = vi.hoisted(() => ({
    conversations: undefined as ReturnType<typeof createDemoConversations> | undefined,
}));
vi.mock('../docs/examples/local-apps/demoMessages', async (original) => {
    const actual = await original<typeof import('../docs/examples/local-apps/demoMessages')>();
    return {
        ...actual,
        createDemoConversations: () => fixtures.conversations ?? actual.createDemoConversations(),
    };
});
const regional: RegionalPreferences = {
    country: 'US',
    language: 'en',
    currency: 'USD',
    dateFormat: RegionalDateFormat.Locale,
    timeFormat: RegionalTimeFormat.TwelveHour,
    timeZone: 'UTC',
};
afterEach(() => {
    fixtures.conversations = undefined;
    vi.useRealTimers();
});
const action = (type: typeof SimulatorActionType.OpenThread, threadId: string) => ({
    type: SimulatorDispatchActionType.SimulatorAction,
    action: { type, threadId },
});

describe('example session persistence adapters', () => {
    it('keeps composer reset ownership, normalizes supported and unsupported recipients and appends existing threads', () => {
        const { result, rerender } = renderHook((preferences) => useDemoSession(preferences), {
            initialProps: regional,
        });
        const initial = result.current.state.payload.sms?.threads?.length ?? 0;
        act(() =>
            result.current.messageCompose.onChange?.({
                phoneNumber: 'draft',
                messageBody: 'unsent',
            }),
        );
        act(() =>
            result.current.dispatch({
                type: SimulatorDispatchActionType.NavLocal,
                app: SimulatorApp.Messages,
                screen: SimulatorMessagesScreenId.NewThread,
            }),
        );
        expect(result.current.messageCompose.draft).toEqual({ phoneNumber: '', messageBody: '' });
        act(() =>
            result.current.messageCompose.onSend?.({
                phoneNumber: DEMO_CONTACTS.Taylor.number,
                messageBody: ' existing reply ',
            }),
        );
        expect(result.current.state.payload.sms?.threads?.length).toBe(initial);
        act(() =>
            result.current.messageCompose.onSend?.({
                phoneNumber: DEMO_CONTACTS.Casey.number,
                messageBody: 'new known contact',
            }),
        );
        expect(
            result.current.state.payload.sms?.threads?.some(
                (item) => item.senderName === DEMO_CONTACTS.Casey.name,
            ),
        ).toBe(true);
        act(() =>
            result.current.messageCompose.onSend?.({
                phoneNumber: '2025550198',
                messageBody: 'new caller',
            }),
        );
        expect(
            result.current.state.payload.sms?.threads?.some(
                (item) => item.senderNumber === '+12025550198',
            ),
        ).toBe(true);
        rerender({ ...regional, country: 'not-supported' });
        act(() =>
            result.current.messageCompose.onSend?.({
                phoneNumber: 'not a phone',
                messageBody: 'text',
            }),
        );
        act(() =>
            result.current.messageCompose.onSend?.({
                phoneNumber: '+12025550199 ext. 12',
                messageBody: 'extension retained',
            }),
        );
        expect(
            result.current.state.payload.sms?.threads?.some(
                (item) => item.senderNumber === 'not a phone',
            ),
        ).toBe(true);
        const before = result.current.state.payload.sms;
        act(() => result.current.messageCompose.onSend?.({ phoneNumber: '', messageBody: 'text' }));
        act(() => result.current.messageCompose.onSend?.({ phoneNumber: '123', messageBody: '' }));
        expect(result.current.state.payload.sms).toEqual(before);
        act(() => result.current.dispatch(action(SimulatorActionType.OpenThread, 'missing')));
        act(() => result.current.dispatch(action(SimulatorActionType.OpenThread, 'demo-thread')));
        expect(result.current.messageCompose.draft).toEqual({ phoneNumber: '', messageBody: '' });
        const messages = result.current.state.payload.sms?.thread.messages.length;
        act(() =>
            result.current.dispatch({
                type: SimulatorDispatchActionType.SimulatorAction,
                action: { type: SimulatorActionType.SendReply },
            }),
        );
        act(() =>
            result.current.dispatch({
                type: SimulatorDispatchActionType.SimulatorAction,
                action: { type: SimulatorActionType.SendReply, replyText: '   ' },
            }),
        );
        expect(result.current.state.payload.sms?.thread.messages.length).toBe(messages);
        act(() =>
            result.current.dispatch({
                type: SimulatorDispatchActionType.SimulatorAction,
                action: { type: SimulatorActionType.DialPhone, dialedNumber: '123' },
            }),
        );
        const original = result.current.contacts.records[0];
        assert.ok(original);
        act(() => result.current.contacts.save({ ...original, name: 'Zed' }));
        expect(result.current.contacts.records.at(-1)?.name).toBe('Zed');
        act(() => result.current.contacts.remove(original.id));
        expect(result.current.contacts.records.some((item) => item.id === original.id)).toBe(false);
        act(() => {
            for (const item of result.current.contacts.records)
                result.current.contacts.remove(item.id);
        });
        expect(result.current.state.payload.contacts).toBeNull();
    });
    it('projects absent selection and empty message previews without inventing timestamps', () => {
        fixtures.conversations = [
            { id: 'one', name: '', number: '1', unread: false, messages: [] },
            { id: 'two', name: '', number: '2', unread: true, messages: [] },
        ];
        const { result } = renderHook(() => useDemoSession(regional));
        expect(result.current.state.payload.sms?.thread.messages).toEqual([]);
        expect(result.current.state.payload.sms?.visibleMessageCount).toBe(0);
        expect(result.current.state.payload.sms?.threads?.[0]?.preview).toBe('');
        act(() => result.current.dispatch(action(SimulatorActionType.OpenThread, 'two')));
        expect(result.current.state.payload.sms?.thread.unread).toBe(false);
        act(() =>
            result.current.dispatch({
                type: SimulatorDispatchActionType.SimulatorAction,
                action: { type: SimulatorActionType.SendReply, replyText: 'new reply' },
            }),
        );
        expect(result.current.state.payload.sms?.thread.messages.at(-1)?.text).toBe('new reply');
    });
});
