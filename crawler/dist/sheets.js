// Run independently from the desktop and MCP. Credentials never enter a request to the crawler.
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { dashboard } from './core/insights.js';

const columns = ['date','pages','successful','httpErrors','words','meanMs'];
export function sheetUpdate(rows, sheetId) {
    if (!Number.isSafeInteger(sheetId) || sheetId < 0 || !rows.length || rows.length>12)
        throw Error('Select a dedicated tab and at least one completed crawl');
    const values = [columns,...rows.map(row=>columns.map(k=>k==='date'?new Date(row.date).toISOString():row[k]))];
    return {requests:[{updateCells:{
        range:{sheetId,startRowIndex:0,endRowIndex:13,startColumnIndex:0,endColumnIndex:columns.length},
        rows:values.map(line=>({values:line.map(value=>({userEnteredValue:typeof value==='string'?
            {stringValue:value}:{numberValue:value}}))})), fields:'userEnteredValue'
    }}]};
}

export function destination(sheet, tab) {
    if (!/^[\w-]{15,150}$/.test(sheet??'') || !/^\d{1,10}$/.test(tab??'')) throw Error('Invalid sheet ID or tab gid');
    const link = new URL('https://datastudio.google.com/reporting/create');
    link.search = new URLSearchParams({'ds.connector':'googleSheets','ds.spreadsheetId':sheet,
        'ds.worksheetId':tab,'r.reportName':'Call-a-Crawl by Webline Cloud'});
    return {url:'https://sheets.googleapis.com/v4/spreadsheets/'+sheet+':batchUpdate',link:link.href};
}

export async function refresh(db,config,client) {
    const {sheet,tab,crawl,profile} = config;
    const target = destination(sheet,tab);
    const data = sheetUpdate(dashboard(db,crawl,{profile}),Number(tab));
    await client.request({url:target.url,method:'POST',data,timeout:30000});
    return target.link;
}

async function main() {
    const [path,crawl,sheet,tab,mode] = process.argv.slice(2);
    if (!path || !crawl || !['--once','--watch','--preview'].includes(mode))
        throw Error('Use DB CRAWL_ID SPREADSHEET_ID TAB_GID --preview|--once|--watch');
    const db = new DatabaseSync(path,{readOnly:true});
    const profile = process.env.CAC_SEGMENT;
    try {
        const target = destination(sheet,tab);
        console.log('Google dashboard setup',target.link);
        if (mode==='--preview') {
            console.table(dashboard(db,crawl,{profile}).map(({crawlId,...row})=>row));
            return;
        }
        const {GoogleAuth} = await import('google-auth-library');
        const auth = new GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']});
        const client = await auth.getClient();
        do {
            try {
                await refresh(db,{sheet,tab,crawl,profile},client);
                console.log('Updated A1:F13',new Date().toISOString());
            } catch (e) {
                if (mode!=='--watch') throw e;
                console.error('Refresh failed. Check the saved crawl, account permissions and tab. Retrying in 15 minutes.');
            }
            if (mode==='--watch') await wait(900000);
        } while (mode==='--watch');
    } finally {db.close();}
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
    main().catch(e=>{
        console.error(e.code==='ERR_MODULE_NOT_FOUND'?'Install google-auth-library for Sheets sync.':
            'Check DB, crawl, spreadsheet ID, tab gid, --preview/--once/--watch and Google access. HTTP '+(e.response?.status??'unavailable'));
        process.exitCode=1;
    });
