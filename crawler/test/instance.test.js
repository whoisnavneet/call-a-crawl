import { request } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { serveInstance } from '../dist/instance.js';

const owner = {name:'owner',password:'a long test passphrase'};
const member = {name:'alex',password:'a temporary password'};
const privateKey = 'a private replacement password';
async function start(t) {
    const dir = mkdtempSync(join(tmpdir(), 'cac-team-'));
    const db = join(dir, 'webcrawler.db');
    let server = await serveInstance({db,port:0});
    t.after(async () => {
        await server.close();
        rmSync(dir, {recursive:true,force:true,maxRetries:3});
    });
    async function send(path, data, cookie = '', expected = 200, extra = {}) {
        const origin = 'http://127.0.0.1:' + server.port;
        const headers = {origin,cookie,'content-type':path === '/api/import/bundle' ? 'application/octet-stream' : 'application/json',...extra};
        const r = await fetch(origin + path,{method:data?'POST':'GET', headers, body:JSON.stringify(data)});
        const text = await r.text();
        assert.equal(r.status,expected,path+' '+text.slice(0,150));
        const result = r.headers.get('content-type').includes('json') ? JSON.parse(text) : {text};
        result.cookie = r.headers.get('set-cookie')?.split(';')[0];
        return result;
    }
    const proxy = (proto, host = 'crawl.example.org') => new Promise((ok,fail) => {
        const req = request({host:'127.0.0.1', port:server.port, path:'/account/login',method:'POST',
            headers:{host,origin:'https://' + host,'x-forwarded-proto':proto,'content-type':'application/json'}},r=>{
            r.resume();
            ok({status:r.statusCode,cookie:r.headers['set-cookie']?.[0]});
        });
        req.on('error',fail);
        req.end(JSON.stringify(owner));
    });
    return { send, proxy, db, restart:async () => { await server.close(); server=await serveInstance({db,port:0}); } };
}
const config = {mode:'team',label:'My team',budget:1536,hostname:'crawl.example.org',...owner};
test('local setup, individual accounts, private results, revocation and restart',async t=>{
    const {send,restart,proxy,db}=await start(t);
    await assert.rejects(serveInstance({db,port:0}),/already running or locked/);
    assert.equal((await send('/account/state')).mode,'setup');
    await send('/api/crawls',undefined,'',409);
    await send('/account/setup',config,'',403,{origin:'https://elsewhere.example'});
    await send('/account/setup',{...config,hostname:'*'},'',400);
    await send('/account/setup',{...config,password:'short'},'',400);
    await send('/account/setup',{...config,uri:'file:///tmp/no'},'',400);
    await send('/account/setup',config);
    assert.equal((await proxy('http')).status,403);
    assert.equal((await proxy('https','other.example.org')).status,403);
    const remote = await proxy('https');
    assert.equal(remote.status,200);
    assert.match(remote.cookie,/^__Host-cac=.*HttpOnly; SameSite=Strict; Secure/);
    await send('/account/setup',config,'',409);
    await send('/api/crawls',undefined,'',401);
    await send('/account/login',{...owner,password:'wrong'},'',401);
    const admin=(await send('/account/login',owner)).cookie;
    assert.match((await send('/',undefined,admin)).text,/Manage team/);
    const manage = (action,fields) => send('/account/manage',{action,current:owner.password,...fields},admin);
    await manage('create',member);
    const id=(await send('/account/state',undefined,admin)).users.find(u=>u.name===member.name).id;
    const initial=(await send('/account/login',member)).cookie;
    await send('/api/crawls',undefined,initial,401);
    await send('/account/manage',{action:'password',current:member.password,password:privateKey},initial);
    await send('/api/crawls',undefined,initial,401);
    const login = async ()=>(await send('/account/login',{...member,password:privateKey})).cookie;
    const cookie=await login();
    await send('/account/manage',{action:'create',...owner},cookie,403);
    await send('/api/admin/config',{memoryBudgetMb:1024},cookie,403);
    await send('/api/admin/database/export',undefined,cookie,403);
    assert.equal((await send('/account/state',undefined,cookie)).users,undefined);
    const fixture={format:'wcrawl',version:1,crawl:{id:'fixture',options:{startUrl:'https://example.org/'}},queue:[],links:[],pages:[]};
    await send('/api/import/bundle',fixture,cookie,201);
    assert.equal((await send('/api/crawls',undefined,cookie)).crawls.length,1);
    assert.equal((await send('/api/crawls',undefined,admin)).crawls.length,0);
    await send('/api/crawls/fixture',undefined,admin,404);
    await send('/api/crawls/fixture/export?format=json',undefined,admin,404);
    await manage('settings',{label:'Group A',hostname:config.hostname,budget:1024});
    assert.equal((await send('/api/admin/system',undefined,cookie)).memory.budgetMb,1024);
    await manage('disable',{id});
    await send('/api/crawls',undefined,cookie,401);
    await send('/account/login',{...member,password:privateKey},'',401);
    await manage('enable',{id});
    const session=await login();
    assert.equal((await send('/api/crawls',undefined,session)).crawls.length,1);
    await manage('reset',{id,password:member.password});
    await send('/api/crawls',undefined,session,401);
    await send('/account/logout',{},admin);
    await send('/api/crawls',undefined,admin,401);
    await restart();
    assert.equal((await send('/account/state')).label,'Group A');
    const after=(await send('/account/login',member)).cookie;
    assert.ok((await send('/account/state',undefined,after)).temporary);
});
test('two separate personal instances retain their configuration across restart',async t=>{
    const a=await start(t), b=await start(t);
    for(const [instance,label] of [[a,'Alpha'],[b,'Beta']])
        await instance.send('/account/setup',{mode:'personal',label,budget:1024});
    await a.restart();
    assert.equal((await a.send('/api/admin/config')).nodeName,'Alpha');
    assert.equal((await b.send('/api/admin/config')).nodeName,'Beta');
});
