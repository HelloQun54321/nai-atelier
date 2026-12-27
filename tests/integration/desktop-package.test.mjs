import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promisify } from 'node:util';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { request } from 'node:http';
import sharp from 'sharp';
import { createWorkspace, removeWorkspace } from '../support/workspace.mjs';
import { desktopServerOptions, findDesktopPorts, prepareDesktopWorkspace, isPortFree, runtimeNodePath } from '../../scripts/desktop-runtime.mjs';

// 显式指定已构建应用时才执行，不把耗时发布验收带入普通离线测试。
const executable = process.env.NAI_DESKTOP_TEST_EXE;
const mac = process.platform === 'darwin';
const cleanPath = mac ? '/usr/bin:/bin:/usr/sbin:/sbin' : process.platform === 'win32' ? join(process.env.SystemRoot, 'System32') : '/usr/bin:/bin';
test('桌面安装资源独立启动、D1/R2 持久化、词库可写与退出回收', { skip: !executable, timeout: 100_000 }, async () => {
  const root = createWorkspace('desktop-package-', process.env.NAI_TEST_WORKSPACE);
  const exe = resolve(executable), runtime = mac ? join(dirname(exe), '../Resources/runtime') : join(dirname(exe), 'resources', 'runtime');
  assert.match(await readFile(join(runtime, 'scripts', 'agent-compaction.mjs'), 'utf8'), /prepareCompaction/);
  const data = join(root, '数据 中文 空格'), documents = join(root, '文档');
  const occupied = createServer(socket => socket.destroy());
  let child, ports;
  const logs = [];
  const diagnostic = () => logs.join('').replace(/^.*(?:局域网四位密码|localhost|手机访问地址|http:\/\/\d+\.).*$/gm, '').slice(-2000);
  try {
    // 精简后的真实安装依赖验证，不联网调用模型或下载反推权重。
    const native = execFileSync(runtimeNodePath(runtime), ['--no-warnings', '--input-type=module', '-e', "import assert from 'node:assert/strict'; const sharp=(await import('sharp')).default; const {decode}=await import('fast-png'); const ort=await import('onnxruntime-node'); const image=decode(await sharp({create:{width:2,height:2,channels:4,background:'#fff'}}).png().toBuffer()); assert.equal(image.width,2); assert.equal(image.height,2); assert.deepEqual(Array.from(new ort.Tensor('float32',Float32Array.from([1,2]),[1,2]).data),[1,2]); await import('@earendil-works/pi-agent-core'); for(const api of ['openai-completions','openai-responses','anthropic-messages']) await import('@earendil-works/pi-ai/api/'+api); console.log('native-and-providers-ok');"], { cwd: runtime, env: { ...process.env, PATH: cleanPath }, windowsHide: true, encoding: 'utf8', timeout: 20_000 });
    assert.match(native, /native-and-providers-ok/);
    // 使用普通高位端口，避免系统随机分配到 Fetch 拒绝访问的 IRC 等保留端口。
    const occupiedPort = (await findDesktopPorts({ preferred: 35000 })).gateway;
    await new Promise(done => occupied.listen({ port: occupiedPort, host: '127.0.0.1' }, done));
    const base = occupied.address().port;
    ports = await findDesktopPorts({ preferred: base });
    assert.notEqual(ports.gateway, base);
    const { workspace } = await prepareDesktopWorkspace(runtime, data);
    const spec = desktopServerOptions({ runtimeRoot: runtime, workspace, executable: exe, ports, documents, env: { ...process.env, PATH: cleanPath } });
    const start = async () => {
      child = spawn(spec.command, spec.args, spec.options);
      child.stdout.on('data', chunk => logs.push(String(chunk))); child.stderr.on('data', chunk => logs.push(String(chunk)));
      const deadline = Date.now() + 35_000;
      while (Date.now() < deadline) {
        assert.equal(child.exitCode, null, diagnostic());
        const identity = await fetch(`http://127.0.0.1:${ports.launcher}/__atelier/launcher`).then(r => r.json()).catch(() => null);
        if (identity?.phase === 'running') { assert.equal(await realpath(identity.projectDir), await realpath(workspace)); assert.equal(identity.pid, child.pid); return; }
        await new Promise(done => setTimeout(done, 250));
      }
      throw new Error('安装资源启动超时：' + diagnostic());
    };
    const stop = async () => { const closed = once(child, 'close'); child.send({ type: 'atelier-shutdown' }); await closed; child = null; };
    const api = async (path, body) => {
      const res = await fetch(`http://127.0.0.1:${ports.gateway}${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await res.json(); assert.equal(res.ok, true, JSON.stringify(result)); return result;
    };
    await start();
    assert.match(await (await fetch(`http://127.0.0.1:${ports.gateway}/`)).text(), /NAI Atelier/);
    assert.deepEqual(await api('/api/chains'), []);
    assert.equal((await api('/api/lan/status')).authorized, true);
    const state = await api('/api/prompt-agent/config');
    assert.equal(state.configured, false);
    assert.deepEqual(state.configuredProviders, []);
    const chain = await api('/api/chains', { name: '合成部署验证', basePrompt: 'synthetic test', previewImage: null });
    const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#ffffff' } }).png().toBuffer();
    const saved = await api('/api/local-history', { id: 'synthetic-desktop-history', imageUrl: 'data:image/png;base64,' + png.toString('base64'), prompt: 'synthetic test' });
    const image = await fetch(`http://127.0.0.1:${ports.gateway}${saved.item.imageUrl}`);
    assert.equal(image.ok, true); assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    await mkdir(join(workspace, 'public', 'tag-data'), { recursive: true });
    await writeFile(join(workspace, 'public', 'tag-data', 'synthetic.json'), '{"synthetic":true}');
    assert.deepEqual(await (await fetch(`http://127.0.0.1:${ports.gateway}/tag-data/synthetic.json`)).json(), { synthetic: true });
    assert.equal((await api('/api/local-maintenance/desktop-launcher/status')).batPath, exe);
    assert.equal((await fetch(`http://127.0.0.1:${ports.gateway}/api/local-maintenance/desktop-launcher/download`)).status, 409);
    const dictionary = await api('/api/tag-dictionary');
    assert.equal(dictionary.available, true);
    assert.equal(dictionary.manifest.count, 0);
    // 未完成的上传同样阻止安装；不需要实际生图或真实账户。
    const upload = request(`http://127.0.0.1:${ports.gateway}/api/local-history`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': '10000' } });
    upload.on('error', () => {}); upload.write('{');
    await new Promise(done => setTimeout(done, 100));
    const rejected = once(child, 'message');
    child.send({ type: 'atelier-prepare-update', requestId: 'synthetic-busy' });
    assert.match((await rejected)[0].error, /仍在进行/);
    upload.destroy();
    await new Promise(done => setTimeout(done, 100));
    // 真正的 IPC 更新准备冻结所有入口，防止手机在检查后启动新任务。
    // 已断开的请求仍可能在等待后台中止写入，只有确认空闲后才能冻结入口。
    for (let attempt = 0; ; attempt++) {
      const prepared = once(child, 'message');
      child.send({ type: 'atelier-prepare-update', requestId: 'synthetic-update' });
      const [ready] = await prepared;
      assert.equal(ready.type, 'atelier-update-ready');
      if (!ready.error) break;
      assert.match(ready.error, /仍在进行/);
      assert.ok(attempt < 60, ready.error);
      await new Promise(done => setTimeout(done, 200));
    }
    assert.equal((await fetch(`http://127.0.0.1:${ports.gateway}/api/chains`, { method: 'POST', body: '{}' })).status, 503);
    child.send({ type: 'atelier-cancel-update' });
    await new Promise(done => setTimeout(done, 50));
    assert.ok(Array.isArray(await api('/api/chains')));
    const { backup } = await api('/api/local-maintenance/backup/start', { label: 'desktop-ci' });
    let status = await api('/api/local-maintenance/backup/status');
    for (let i = 0; status.running && i < 100; i++) {
      await new Promise(done => setTimeout(done, 200));
      status = await api('/api/local-maintenance/backup/status');
    }
    assert.equal(status.phase, 'completed', status.error);
    assert.equal(status.lastBackup.name, backup.name);
    assert.ok(status.backups.some(item => item.name === backup.name && item.hasLocalData));
    await stop();
    for (const port of [ports.gateway, ports.worker, ports.tagUpdate, ports.launcher]) assert.equal(await isPortFree(port), true, `未释放 ${port}`);
    await start();
    assert.equal((await api('/api/chains')).find(entry => entry.id === chain.id).name, '合成部署验证');
    const history = await api('/api/local-history');
    assert.equal(history.items.some(entry => entry.id === saved.item.id), true);
    assert.deepEqual(Buffer.from(await (await fetch(`http://127.0.0.1:${ports.gateway}${saved.item.imageUrl}`)).arrayBuffer()), png);
    assert.ok((await api('/api/local-maintenance/backup/status')).backups.some(item => item.name === backup.name && item.hasLocalData));
    // 模拟桌面父进程意外结束：IPC 断开同样应清理后台整棵进程树。
    const exited = once(child, 'exit'); child.disconnect(); await exited;
    child.stdout.destroy(); child.stderr.destroy(); child = null;
    for (const port of [ports.gateway, ports.worker, ports.tagUpdate, ports.launcher]) assert.equal(await isPortFree(port), true);
    assert.equal(occupied.listening, true);
    await writeFile(join(root, 'verified.json'), JSON.stringify({ exe, ports, persisted: true }));
  } catch (error) {
    console.error(diagnostic());
    throw error;
  } finally {
    if (child && child.exitCode === null && !child.signalCode) {
      if (mac) {
        const closed = once(child, 'close');
        child.kill();
        await closed;
      } else {
        try { execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* 已退出 */ }
      }
    }
    await new Promise(done => occupied.close(done));
    // 统一测试入口在所有子进程退出后回收本次工作区，避免 Windows 文件句柄尚未释放。
    if (!process.env.NAI_TEST_WORKSPACE) removeWorkspace(root);
  }
});

test('桌面应用以独立目录和端口实际渲染，验证当前平台桥接并自动退出', { skip: !executable, timeout: 185_000 }, async () => {
  const root = createWorkspace('desktop-render-', process.env.NAI_TEST_WORKSPACE);
  const output = join(root, 'result.json'), data = join(root, '合成工作区');
  const env = {
    ...process.env, NAI_DESKTOP_PORT: '38000', NAI_DESKTOP_DATA_DIR: data, NAI_DESKTOP_SELF_TEST: output,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  try {
    await promisify(execFile)(resolve(executable), [], { cwd: root, env, windowsHide: true, timeout: 160_000 });
    const report = JSON.parse(await readFile(output, 'utf8'));
    assert.equal(report.rendered, true);
    assert.equal(report.platform, process.platform);
    assert.equal(report.arch, process.arch);
    assert.equal(await realpath(report.workspace), await realpath(join(data, 'workspace')));
    const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
    assert.equal(report.version, pkg.version);
    assert.equal(new URL(report.url).origin, 'http://localhost:' + report.ports.gateway);
    const { channels } = await sharp(output + '.png').stats();
    assert.ok(channels.slice(0, 3).some(channel => channel.stdev > 5), '首屏应显示真实内容');
  } finally {
    if (!process.env.NAI_TEST_WORKSPACE) removeWorkspace(root);
  }
});
