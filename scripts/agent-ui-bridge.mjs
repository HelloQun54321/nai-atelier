import { randomUUID } from 'node:crypto';
/**
 * 极薄客户端状态/命令桥（Live State Bridge）：
 * 仅用于与发起标签页协作处理内存态草稿、像素/漫画画布指令与可选视图跳转，不扫描或模拟点击 DOM。
 */
export class AgentUiBridge {
  pending = new Map();
  // 标签页最近一次与服务通信的时间：认领、回执、草稿推送或任务轮询都算仍在线。
  seen = new Map();
  touch(sessionId, clientId) {
    if (!sessionId || !clientId) return;
    const key = `${sessionId}\u0000${clientId}`;
    this.seen.delete(key); this.seen.set(key, Date.now());
    if (this.seen.size > 200) this.seen.delete(this.seen.keys().next().value);
  }
  seenSince(sessionId, clientId, time) { return (this.seen.get(`${sessionId}\u0000${clientId}`) || 0) > time; }
  request(sessionId, operation, emit, signal, timeout, clientId = '') {
    const timeoutOptions = timeout && typeof timeout === 'object' ? timeout : null;
    const explicitTimeout = Number(timeoutOptions ? timeoutOptions.timeoutMs : timeout);
    const operationTimeout = Number(operation?.timeoutMs);
    const timeoutMs = Number.isFinite(explicitTimeout) && explicitTimeout > 0
      ? explicitTimeout
      : Number.isFinite(operationTimeout) && operationTimeout > 0
        ? operationTimeout
        : 20_000;
    const abortSignal = timeoutOptions?.signal ?? signal;
    if (abortSignal?.aborted) return Promise.reject(new Error('客户端操作已停止'));
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const finish = (error, result) => {
        clearTimeout(timer); abortSignal?.removeEventListener('abort', abort); this.pending.delete(requestId);
        if (error) { try { emit({ type: 'ui_cancel', requestId, clientId }); } catch { /* 流已断开，失效请求不会再出现在恢复列表。 */ } }
        if (error) reject(error); else resolve(result);
      };
      const abort = () => finish(new Error('客户端操作已停止'));
      const timer = setTimeout(() => finish(new Error('当前客户端未响应，请确认页面仍处于打开状态')), timeoutMs);
      const expiresAt = Date.now() + timeoutMs;
      this.pending.set(requestId, { sessionId, clientId, operation, expiresAt, finish, emit, claimId: '' });
      abortSignal?.addEventListener('abort', abort, { once: true });
      try { emit({ type: 'ui_request', requestId, operation, clientId, expiresAt }); } catch (error) { finish(error); }
    });
  }
  list(sessionId, clientId) {
    if (!clientId) return [];
    this.touch(sessionId, clientId);
    return [...this.pending].filter(([, item]) => item.sessionId === sessionId && item.clientId === clientId && item.expiresAt > Date.now()).map(([requestId, item]) => ({ requestId, operation: item.operation, clientId, expiresAt: item.expiresAt, claimId: item.claimId }));
  }
  owned(sessionId, payload) {
    this.touch(sessionId, payload?.clientId);
    const pending = this.pending.get(payload?.requestId);
    if (!pending || pending.sessionId !== sessionId || pending.expiresAt <= Date.now() || pending.clientId && pending.clientId !== payload.clientId) throw Object.assign(new Error('客户端请求已过期或不属于当前标签页'), { status: 409 });
    return pending;
  }
  claim(sessionId, payload) {
    const pending = this.owned(sessionId, payload);
    if (pending.claimId) return { execute: false, claimId: pending.claimId };
    pending.claimId = randomUUID();
    return { execute: true, claimId: pending.claimId };
  }
  reply(sessionId, payload) {
    const pending = this.owned(sessionId, payload);
    if (pending.clientId && (!pending.claimId || payload.claimId !== pending.claimId)) throw Object.assign(new Error('客户端请求尚未认领或回执令牌无效'), { status: 409 });
    if (payload.error) pending.finish(new Error(String(payload.error).slice(0, 500)));
    else {
      const result = payload.result;
      const imageReply = pending.operation.action === 'command' && ['inspect_edit_canvas', 'inspect_comic_canvas'].includes(pending.operation.command);
      const serialized = JSON.stringify(result ?? null);
      if (result === undefined || typeof serialized !== 'string' || serialized.length > (imageReply ? 1_600_000 : 65_536)) {
        throw Object.assign(new Error('客户端回执格式无效或体积超限'), { status: 400 });
      }
      pending.finish(null, result);
    }
    return { ok: true };
  }
  cancel(sessionId) { for (const item of this.pending.values()) if (item.sessionId === sessionId) item.finish(new Error('客户端操作已停止')); }
}
