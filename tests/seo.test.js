// Search engines: each public page carries its own text, private pages carry none, and only the public lists are open
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';

vi.mock('../server/src/db.js', () => ({
  query: async (sql, p) => ({
    rows: /from rooms r where r.id/.test(sql) && p[0] === '7' ? [{ id: 7, type: 'Single room', area: '<b>Kotei</b>', region: 'Ashanti', price: 500, advance_months: 6 }] : [],
  }),
}));
const { sendPage, seoFiles } = await import('../server/src/lib/seo.js');

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agx-seo-')), 'index.html');
fs.writeFileSync(file, '<head><!-- seo --><!-- /seo --></head><body><div id="root"></div></body>');
const app = express().use(seoFiles).use(sendPage(file));
const root = async (p) => (await request(app).get(p)).text.split('<div id="root">')[1];

describe('page text for search engines', () => {
  it('public pages carry a heading, text and links', async () => {
    const t = await root('/hostels');
    expect(t).toContain('<h1>Student hostels');
    expect(t).toContain('<a href="/rooms">');
  });
  it("a room's page carries its own facts, made safe", async () => {
    const t = await root('/rooms/7');
    expect(t).toContain('Single room in &lt;b&gt;Kotei&lt;/b&gt;');
    expect(t).not.toContain('<b>');
  });
  it("only the home page tells Google the site's name", async () => {
    const name = async (p) => (await request(app).get(p)).text.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1];
    expect(JSON.parse(await name('/')).name).toBe('AGENTX');
    for (const p of ['/hostels', '/landlord']) expect(await name(p)).toBeUndefined();
  });
  it('private pages and missing rooms carry none', async () => {
    for (const p of ['/landlord', '/rent', '/staff', '/rooms/8']) expect(await root(p)).toMatch(/^<\/div>/);
  });
});

describe('robots.txt', () => {
  // the longest matching rule wins, as Google reads it
  const open = (txt, p) =>
    txt
      .split('\n')
      .map((l) => l.match(/^(Allow|Disallow): (.+)$/))
      .filter((m) => m && (m[2].endsWith('$') ? p === m[2].slice(0, -1) : p.startsWith(m[2])))
      .sort((a, b) => b[2].length - a[2].length || (a[1] === 'Allow' ? -1 : 1))[0][1] === 'Allow';
  it('opens only the public room and hostel lists', async () => {
    const txt = (await request(app).get('/robots.txt')).text;
    for (const p of ['/', '/rooms/7', '/h/unity', '/api/rooms', '/api/rooms/7', '/api/hostels/find', '/api/hostels/public/unity']) expect([p, open(txt, p)]).toEqual([p, true]);
    for (const p of ['/api/auth/me', '/api/hostels/mine', '/api/hostels/5', '/api/payments', '/api/chats', '/api/landlord/rooms', '/landlord', '/hostel']) expect([p, open(txt, p)]).toEqual([p, false]);
  });
});
