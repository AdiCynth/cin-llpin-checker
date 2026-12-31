// Converts a saved Claude Code session (.jsonl) to Markdown, word for word.
//
//   node scripts/export-chat.mjs <session.jsonl> <output.md> <stop-before>
//
// <stop-before> is an ISO time. Records from then on are left out, which keeps
// the request to export the chat out of the export itself.
//
// Kept exactly: every typed message and every visible reply.
// One line each: tool calls.
// Left out: tool output, hidden reasoning and text the app added.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';

const [source, target, stopBefore] = process.argv.slice(2);
if (!source || !target || Number.isNaN(Date.parse(stopBefore))) {
  console.error('Usage: node scripts/export-chat.mjs <session.jsonl> <output.md> <stop-before ISO time>');
  process.exit(1);
}

const SYSTEM_BLOCK = /^\s*<system-reminder>[\s\S]*<\/system-reminder>\s*$/;
// The app wraps pasted messages in these tags; the text between them is the message.
const PASTE_WRAPPER = /^\s*<pasted_content id="[^"]*">\n([\s\S]*)\n<\/pasted_content id="[^"]*">\s*$/;

const records = readFileSync(source, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
const sections = [];
let mine = 0;
let replies = 0;
let tools = 0;

for (const record of records) {
  if (record.isSidechain || record.isMeta || !record.message) continue;
  if (Date.parse(record.timestamp) >= Date.parse(stopBefore)) continue;

  if (record.type === 'user' && record.origin?.kind === 'human') {
    sections.push(`## Me (${formatTime(record.timestamp)})\n\n${typedText(record.message.content)}`);
    mine += 1;
  } else if (record.type === 'assistant') {
    for (const block of record.message.content) {
      if (block.type === 'text') {
        sections.push(`## Claude (${formatTime(record.timestamp)})\n\n${block.text}`);
        replies += 1;
      } else if (block.type === 'tool_use') {
        sections.push(`> Tool: ${describeTool(block)}`);
        tools += 1;
      }
    }
  }
}

const header = [
  '# Building the CIN and LLPIN format checker',
  '',
  'Exported from the saved Claude Code session by `scripts/export-chat.mjs`. Messages and replies are word for word. '
    + 'Tool calls are shortened to one line. Tool output, hidden reasoning and text added by the app are left out. '
    + 'A few short progress notes that appeared in the app were not saved in the session file, so they are missing here. '
    + 'Times are in IST.',
].join('\n');

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${[header, ...sections].join('\n\n')}\n`);
console.log(`${mine} messages, ${replies} replies, ${tools} tool calls -> ${target}`);

function typedText(content) {
  const blocks = typeof content === 'string' ? [content] : content.filter((b) => b.type === 'text').map((b) => b.text);
  return blocks
    .filter((text) => !SYSTEM_BLOCK.test(text))
    .map((text) => PASTE_WRAPPER.exec(text)?.[1] ?? text)
    .join('\n\n');
}

function describeTool({ name, input }) {
  const tool = name.replace(/^mcp__.*__/, '');
  const detail = input.description
    ?? input.query
    ?? input.intro
    ?? (input.file_path && basename(input.file_path.replaceAll('\\', '/')))
    ?? (input.actions && input.actions.map((action) => action.input?.action ?? action.name).join(', '))
    ?? (tool === 'update_plan' ? 'next step' : input.name)
    ?? '';
  return `${tool}${detail ? `: ${detail}` : ''}`.replace(/\s+/g, ' ');
}

function formatTime(timestamp) {
  const time = new Date(timestamp).toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' });
  return `${time} IST`;
}
