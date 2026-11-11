import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRegistrationTimeMap, earliestRegistrationTimestamp, registrationTimestamp, sortByRegistration } from '../src/registration-order.js';

test('registration order restores legacy dates from creation snapshots', () => {
  const records = [{ id: 'old' }, { id: 'new' }];
  const history = [
    { time: 300, snapshot: { item: { id: 'new' } } },
    { time: 200, snapshot: { depois: { id: 'old' } } },
    { time: 100, snapshot: { item: { id: 'old' } } },
  ];
  const times = buildRegistrationTimeMap(records, history);

  assert.equal(registrationTimestamp(records[0], times), 100);
  assert.deepEqual(sortByRegistration(records, times).map((record) => record.id), ['old', 'new']);
  assert.deepEqual(sortByRegistration(records, times, 'newest-first').map((record) => record.id), ['new', 'old']);
});

test('registration order preserves batches and orders grouped items by their first registration', () => {
  const times = new Map([['item-old', 100], ['item-new', 300], ['account', 200]]);
  const groups = [
    { items: [{ id: 'item-new' }, { id: 'item-old' }] },
    { id: 'empty-account', createdAt: 250, items: [] },
  ];

  assert.equal(registrationTimestamp(groups[0], times), 100);
  assert.deepEqual(sortByRegistration([{ id: 'first' }, { id: 'second' }]).map((record) => record.id), ['first', 'second']);
  assert.deepEqual(sortByRegistration(groups, times).map((record) => record.id), [undefined, 'empty-account']);
});

test('adding a newer item does not change its account card registration position', () => {
  const times = new Map([['item-old', 100], ['item-new', 300], ['other-account', 200]]);
  const accountItems = [{ id: 'item-new' }, { id: 'item-old' }];
  const groups = [
    { id: 'account-with-new-item-date', createdAt: earliestRegistrationTimestamp(accountItems, times), items: accountItems },
    { id: 'other-account', createdAt: 200, items: [] },
  ];

  assert.equal(earliestRegistrationTimestamp(accountItems, times), 100);
  assert.deepEqual(sortByRegistration(groups, times).map((group) => group.id), [
    'account-with-new-item-date',
    'other-account',
  ]);
});
