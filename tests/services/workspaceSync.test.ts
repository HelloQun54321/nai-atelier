// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

class MockBroadcastChannel {
  static instances = new Set<MockBroadcastChannel>();
  name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;

  constructor(name: string) {
    this.name = name;
    MockBroadcastChannel.instances.add(this);
  }

  postMessage(data: unknown) {
    for (const peer of MockBroadcastChannel.instances) {
      if (peer === this || peer.name !== this.name) continue;
      peer.onmessage?.({ data } as MessageEvent);
    }
  }

  close() {
    MockBroadcastChannel.instances.delete(this);
  }
}

describe('workspaceSync', () => {
  afterEach(() => {
    MockBroadcastChannel.instances.clear();
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('delivers same-window events only to includeSelf subscribers and broadcasts cross-window events', async () => {
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
    const { publishWorkspaceSync, subscribeWorkspaceSync } = await import('../../services/workspaceSync');

    const crossOnly = vi.fn();
    const withSelf = vi.fn();
    const unsubA = subscribeWorkspaceSync('chains', crossOnly);
    const unsubB = subscribeWorkspaceSync('character-references', withSelf, { includeSelf: true });

    publishWorkspaceSync('chains', { action: 'create', id: 'c1' });
    expect(crossOnly).not.toHaveBeenCalled();

    publishWorkspaceSync('character-references', { action: 'create', id: 'r1' });
    expect(withSelf).toHaveBeenCalledTimes(1);
    expect(withSelf.mock.calls[0][0]).toMatchObject({
      topic: 'character-references',
      external: false,
      detail: { action: 'create', id: 'r1' },
    });

    // Simulate another localhost:3000 browser window posting onto the same channel
    const otherWindow = new MockBroadcastChannel('nai-atelier-sync-v1');
    otherWindow.postMessage({
      topic: 'chains',
      detail: { action: 'create', id: 'c2' },
      originWindowId: 'other-window-id',
      timestamp: Date.now(),
    });
    expect(crossOnly).toHaveBeenCalledTimes(1);
    expect(crossOnly.mock.calls[0][0]).toMatchObject({
      topic: 'chains',
      external: true,
      detail: { action: 'create', id: 'c2' },
    });

    unsubA();
    unsubB();
    otherWindow.postMessage({
      topic: 'chains',
      detail: { action: 'delete', id: 'c2' },
      originWindowId: 'other-window-id',
      timestamp: Date.now(),
    });
    expect(crossOnly).toHaveBeenCalledTimes(1);
  });

  it('does not generate random IDs at module import time (Cloudflare Workers global scope safety)', async () => {
    const randomSpy = vi.spyOn(Math, 'random');
    const uuidSpy = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? vi.spyOn(crypto, 'randomUUID')
      : null;

    await import('../../services/workspaceSync');

    expect(randomSpy).not.toHaveBeenCalled();
    if (uuidSpy) expect(uuidSpy).not.toHaveBeenCalled();
    randomSpy.mockRestore();
    uuidSpy?.mockRestore();
  });
});
