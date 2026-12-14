import assert from 'node:assert/strict';
import { workflowItems, needsAttention } from './workflow.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const today = '2026-01-15';
const rows = [
    { id:'saved',stage:'Saved' },
    { id:'verify',stage:'Verify',review:'2026-01-16' },
    { id:'assessment',stage:'Assessment',tasks:JSON.stringify([{title:'Independent task',date:today,done:false}]) },
    { id:'applied',stage:'Applied',tasks:JSON.stringify([{title:'Undated work',date:'',done:false},{title:'Finished',date:today,done:true}]) },
    { id:'closed',stage:'Rejected',review:today,tasks:JSON.stringify([{title:'Independent closed-record task',date:today,done:false}]) },
    { id:'archived',stage:'Saved',archived:'yes',tasks:JSON.stringify([{title:'Hidden',date:today,done:false}]) }
];
const queue=workflowItems(rows,today), attention=queue.filter(needsAttention);
assert.equal(queue.length,6);
assert.equal(attention.length,5);
assert.equal(queue.filter(item=>item.recordId==='saved')[0].kind,'lead');
assert.equal(queue.filter(item=>item.recordId==='verify')[0].status,'Upcoming');
assert.equal(queue.filter(item=>item.recordId==='closed').length,1);
assert.ok(!queue.some(item=>item.recordId==='archived'));
rows[2].stage='Assessment done';
assert.equal(workflowItems(rows,today).filter(item=>item.recordId==='assessment').length,1,'Assessment completion preserves unrelated work');
rows[3].tasks=JSON.stringify([{title:'Undated work',date:'',done:true}]);
assert.ok(!workflowItems(rows,today).some(item=>item.recordId==='applied'));

const home=fs.mkdtempSync(path.join(os.tmpdir(),'role-workflow-'));
const cli=(args,p)=>JSON.parse(execFileSync(process.execPath,['app.js',...args],{env:{...process.env,ROLEBOOK_HOME:home},input:p ? JSON.stringify(p) : undefined,encoding:'utf8'}));
try {
    cli(['summary','--init']);
    const batch={rows:[{company:'Fictional Works',role:'Designer',stage:'Saved',key:'lead',tasks:JSON.stringify([{title:'Review salary',date:'',done:false}])}]};
    const preview=cli(['batch'],batch);
    cli(['batch'],{...batch,apply:preview.token});
    assert.equal(cli(['summary']).attention,2);
    assert.equal(cli(['due']).length,1,'Due records are deduplicated while the action count includes both items');
    assert.equal(cli(['workflow']).filter(needsAttention).length,2);
    assert.equal(cli(['batch'],batch).add,0);
    console.log('Shared workflow tests passed');
} finally { fs.rmSync(home,{recursive:true,force:true}); }
