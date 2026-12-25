import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leavesWorkspace } from '../../packages/loopar/core/global/router-utils.ts';

test('a route of another workspace is a full page load', () => {
  for (const [url, current] of [
    ['/auth/login', 'desk'], ['/auth/login?redirect=%2Fdesk', 'desk'], ['/Auth/login', 'desk'], ['/auth?x=1', 'web'],
    ['/', 'desk'], ['/contact', 'portal'], ['/desk', 'web'], ['/desk/User/list', 'auth'], ['/portal#a', 'web'],
    ['/loopar/system/update', 'desk'], ['/desk', 'kiosk'],
  ]) assert.equal(leavesWorkspace(url, current), true, `${current} → ${url}`);
});

test('routes of the same workspace stay in the page', () => {
  for (const [url, current] of [
    ['/desk', 'desk'], ['/desk/User/list?page=2', 'desk'], ['/desk?x=1', 'desk'], ['/auth/recoveryUser', 'auth'],
    ['/es/pricing', 'web'], ['/', 'web'], ['/portal/Profile/update', 'portal'],
  ]) assert.equal(leavesWorkspace(url, current), false, `${current} → ${url}`);
});

test('a kiosk keeps the links of the web pages it renders', () => {
  assert.equal(leavesWorkspace('/station', 'kiosk'), false);
});

test('what is not an absolute in-app path never leaves', () => {
  for (const url of ['', undefined, null, -1, 'update?name=x', '#top', '//cdn.example.com/x', 'https://loopar.build'])
    assert.equal(leavesWorkspace(url, 'desk'), false, String(url));
});
