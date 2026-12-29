#!/usr/bin/env node
// doc-quality 术语保护 / 派生错误规则回归测试（Node 内置模块，无第三方依赖）

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const DQ = path.join(__dirname, 'doc-quality.js');
let failed = 0;

function run(file, extra = []) {
  const r = spawnSync(process.execPath, [DQ, file, '--json', '--quiet', ...extra], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* leave null */ }
  return { status: r.status, json, stdout: r.stdout, stderr: r.stderr };
}

function makeTmp(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-quality-test-'));
  const file = path.join(dir, 'case.md');
  fs.writeFileSync(file, content);
  return { dir, file };
}

function check(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${name}: ${e.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// 1. 保护写法：地瓜机器人 属于合法写法，不应报 term/wrong-form
check('保护写法「地瓜机器人」不被当作错误写法', () => {
  const { dir, file } = makeTmp('# 测试\n\n地瓜机器人开发者社区为开发者提供地瓜机器人相关文档支持，本示例用于验证保护写法不会被识别为错误术语。\n');
  const r = run(file);
  assert(r.json, 'doc-quality 未输出合法 JSON');
  const termFindings = r.json.findings.filter(f => f.rule.startsWith('term/'));
  assert(termFindings.length === 0, `不应有术语发现，实际: ${JSON.stringify(termFindings)}`);
  fs.rmSync(dir, { recursive: true, force: true });
});

// 2. 单独出现的 地瓜 仍应报错并自动替换；地瓜机器人 保持原样
check('「地瓜」正常替换，且不破坏「地瓜机器人」', () => {
  const { dir, file } = makeTmp('# 测试\n\n本文说明历史代号地瓜应统一写法，同时保留地瓜机器人这一合法称谓，并确保单独出现的地瓜被替换为标准写法。\n');
  const scan = run(file);
  assert(scan.json.findings.some(f => f.rule === 'term/wrong-form' && f.message.includes('地瓜')), '未检出 standalone 地瓜');
  const fixed = run(file, ['--fix']);
  assert(fixed.status === 0 || fixed.status === 1, `fix 异常退出: ${fixed.status}`);
  const out = fs.readFileSync(file, 'utf8');
  assert(out.includes('地瓜机器人'), '地瓜机器人被误改');
  assert(!out.includes('D-Robotics 机器人'), '生成了 D-Robotics 机器人');
  assert(!out.includes('历史代号地瓜'), 'standalone 地瓜未替换');
  assert(out.includes('D-Robotics'), '未替换为标准写法 D-Robotics');
  fs.rmSync(dir, { recursive: true, force: true });
});

// 3. 派生错误：D-Robotics 机器人 / D-Robotics机器人 应报 term/derived-form
check('派生错误「D-Robotics 机器人」被检出', () => {
  const { dir, file } = makeTmp('# 测试\n\n示例说明错误派生写法 D-Robotics 机器人 不应出现，检查器应报告该问题以便人工确认修正。\n');
  const r = run(file);
  assert(r.json, 'doc-quality 未输出合法 JSON');
  assert(r.json.findings.some(f => f.rule === 'term/derived-form'), '未检出 term/derived-form');
  fs.rmSync(dir, { recursive: true, force: true });
});

check('派生错误「D-Robotics机器人」无空格写法被检出', () => {
  const { dir, file } = makeTmp('# 测试\n\n示例说明错误派生写法 D-Robotics机器人 不应出现，检查器应报告该问题以便人工确认修正。\n');
  const r = run(file);
  assert(r.json, 'doc-quality 未输出合法 JSON');
  assert(r.json.findings.some(f => f.rule === 'term/derived-form'), '未检出无空格派生写法');
  fs.rmSync(dir, { recursive: true, force: true });
});

if (failed) {
  console.error(`✗ ${failed} 个测试失败`);
  process.exit(1);
}
console.log('✓ 全部测试通过');
