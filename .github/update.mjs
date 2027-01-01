import {readFileSync, writeFileSync} from 'node:fs';

const path = 'wuerzburg.json';
const endpoint = 'https://api.vaktija.eu/v4/locations/50';
const prayers = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

async function request(suffix = '') {
  const key = process.env.VAKTIJA_API_KEY?.trim();
  if (!key) throw Error('Repository secret VAKTIJA_API_KEY fehlt');
  const response = await fetch(endpoint + suffix, {
    headers: {'api-key': key},
    redirect: 'error',
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw Error('Vaktija HTTP ' + response.status);
  const {status, data, meta} = await response.json();
  const version = meta?.data_version;
  const location = suffix ? data?.location : data;
  if (status !== 'success' || location?.id !== 50 || location.timezone !== 'Europe/Berlin'
      || typeof version !== 'string' || !version.trim()) {
    throw Error('Ungültige Antwort für Würzburg');
  }
  return {data, version};
}

let saved;
try {
  saved = JSON.parse(readFileSync(path, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// Record one successful check per month even when the API version stays
// unchanged. GitHub disables scheduled jobs after 60 days of repo inactivity.
const checkedMonth = new Date().toISOString().slice(0, 7);
if (saved && (await request('/today')).version === saved.version) {
  console.log('Version unverändert');
  if (saved.checkedMonth !== checkedMonth) {
    writeFileSync(path, JSON.stringify({...saved, checkedMonth}) + '\n');
  }
} else {
  const {data, version} = await request();
  const days = {};
  // Vaktija includes February 29 and supplies local times with DST applied.
  for (let i = 0; i < 366; i++) {
    const date = new Date(Date.UTC(2024, 0, i + 1));
    const key = date.toISOString().slice(5, 10);
    const entry = data.months[date.getUTCMonth() + 1]?.days[date.getUTCDate()];
    days[key] = prayers.map(name => {
      const time = entry?.[name];
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)) {
        throw Error('Ungültige Zeit für ' + key + ' ' + name);
      }
      return time.slice(0, 5);
    });
  }
  writeFileSync(path, JSON.stringify({version, days, checkedMonth}) + '\n');
  console.log('366 Tage für Würzburg gespeichert');
}
