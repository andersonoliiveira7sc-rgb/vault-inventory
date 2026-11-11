function toTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function buildRegistrationTimeMap(records = [], history = []) {
  const ids = new Set(records.map((record) => record?.id).filter((id) => typeof id === 'string'));
  const times = new Map();

  function visit(value, eventTime, seen) {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, eventTime, seen));
      return;
    }

    if (ids.has(value.id) && !times.has(value.id)) {
      times.set(value.id, toTimestamp(value.createdAt) ?? eventTime);
    }
    Object.values(value).forEach((entry) => visit(entry, eventTime, seen));
  }

  for (const event of [...history].reverse()) {
    const eventTime = toTimestamp(event?.time);
    if (eventTime !== null) visit(event.snapshot, eventTime, new WeakSet());
  }
  return times;
}

export function registrationTimestamp(record, times = new Map()) {
  const ownTime = toTimestamp(record?.createdAt);
  if (ownTime !== null) return ownTime;
  const id = typeof record?.id === 'string' ? record.id : record?.itemAccountId;
  if (id && times.has(id)) return times.get(id);
  const itemTimes = (Array.isArray(record?.items) ? record.items : [])
    .map((item) => registrationTimestamp(item, times))
    .filter((time) => time !== null);
  return itemTimes.length ? Math.min(...itemTimes) : null;
}

export function earliestRegistrationTimestamp(records = [], times = new Map()) {
  const timestamps = records
    .map((record) => registrationTimestamp(record, times))
    .filter((timestamp) => timestamp !== null);
  return timestamps.length ? Math.min(...timestamps) : null;
}

export function sortByRegistration(records = [], times = new Map(), direction = 'oldest-first') {
  const timestampDirection = direction === 'newest-first' ? -1 : 1;
  return records
    .map((record, index) => ({ record, index, time: registrationTimestamp(record, times) }))
    .sort((left, right) => {
      if (left.time !== null && right.time !== null && left.time !== right.time) return (left.time - right.time) * timestampDirection;
      if (left.time === null && right.time !== null) return -timestampDirection;
      if (left.time !== null && right.time === null) return timestampDirection;
      return left.index - right.index;
    })
    .map(({ record }) => record);
}
