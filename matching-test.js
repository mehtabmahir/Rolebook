import assert from 'node:assert/strict';
import { matches, posting, matchLabel } from './matching.js';
for (const [left,right] of [
    ['boards.greenhouse.io/example/jobs/123?gh_src=test','job-boards.greenhouse.io/example/jobs/123'],
    ['jobs.ashbyhq.com/example/xyz','jobs.ashbyhq.com/example/xyz/application'],
    ['jobs.lever.co/example/xyz/apply','jobs.lever.co/example/xyz'],
    ['example.wd1.myworkdayjobs.com/jobs/job/Test_R12','example.wd1.myworkdayjobs.com/en-US/jobs/job/Other_R12'],
    ['www.linkedin.com/jobs/view/test-1234/','linkedin.com/jobs/search?currentJobId=1234']
]) {
    const key = url => posting({ postingUrl: 'https://' + url });
    assert.ok(key(left));
    assert.equal(key(left), key(right));
    assert.notEqual(key(left), key('jobs.lever.co/unrelated/xyz'));
}
const history = [{id:'1', company:'Example', role:'Software Engineer', archived:'yes', job:'001', stage:'Rejected'}];
assert.equal(matches({job:'001'},history)[0].rank,2);
assert.equal(matches({company:'Other',job:'001'},history).length,0);
assert.equal(matches({company:'Example',role:'Junior Software Engineer'},history)[0].rank,2);
assert.equal(matches({company:'Example',role:'Designer'},history)[0].rank,1);
assert.equal(matchLabel(undefined),'No match found');
assert.equal(matchLabel({rank:3,stage:'Saved',applied:''}),'Already tracked — not submitted');
assert.equal(matchLabel({rank:3,stage:'Verify',applied:''}),'Already tracked — not submitted');
assert.equal(matchLabel({rank:3,stage:'Rejected',applied:''}),'Previously applied');
assert.equal(matchLabel({rank:3,stage:'Draft',applied:'2026-01-01'}),'Previously applied');
assert.equal(matchLabel({rank:2,stage:'Applied'}),'Possible match — review details');
assert.equal(matchLabel({rank:3,stage:'Not interested',applied:''}),'Not interested — not submitted');
assert.equal(matches({company:'Example',job:'001'},[{...history[0],stage:'Not interested'}, ...history])[0].stage,'Rejected');
