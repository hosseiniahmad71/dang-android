import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('src/main.tsx','utf8');
const settings=readFileSync('src/settings.tsx','utf8');
const css=readFileSync('src/style.css','utf8');
const release=JSON.parse(readFileSync('release/release.json','utf8'));
const gradle=readFileSync('android/app/build.gradle','utf8');
const dashboard=readFileSync('src/dashboard.tsx','utf8');
test('compact dashboard keeps four metrics, member balances and direct installment access',()=>{
 assert.match(dashboard,/className="metric-grid"/);
 assert.equal((dashboard.match(/<Metric\s+title=/g)||[]).length,4);
 assert.doesNotMatch(dashboard,/<AuditSummaryCards|audit-summary-pair/);
 assert.match(dashboard,/className="member-list"/);
 assert.match(dashboard,/className="dashboard-columns"/);
 assert.match(dashboard,/className="month-link" onClick=\{onPlans\}/);
});
test('each dashboard tile opens its own detail view',()=>{
 const metrics=dashboard.split('<Metric').slice(1).map(block=>block.split('/>')[0]);
 for(const [index, section] of ['cash','dues','dues','expenses'].entries()){
  assert.ok(metrics[index].includes(`openAudit('${section}')`));
 }
 assert.ok(dashboard.includes("openAudit('member', m.id)"));
 assert.match(source,/page === 'audit' \? \(\s*<AuditDetailView/);
 assert.match(dashboard,/metric-button/);
 assert.match(css,/\.metric-button:focus-visible/);
});
test('settings and dashboard read the same release version, not V1.0.3',()=>{
 assert.equal(release.versionName,'1.0.7');
 assert.equal(release.versionCode,23);
 assert.equal(release.previousRelease.versionCode,22);
 assert.equal(release.applicationId,'ir.dong.household');
 assert.match(gradle,/versionCode 23/);
 assert.match(gradle,/versionName '1.0.7'/);
 assert.match(settings,/import release from '\.\.\/release\/release\.json';/);
 assert.match(settings,/نسخه V\{release\.versionName\}/);
 assert.doesNotMatch(settings,/نسخه V1\.0\.3/);
 assert.match(source,/نسخه رسمی \{release\.versionName\}/);
 assert.doesNotMatch(source,/<TravelView|travel-entry-banner/);
});

