const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');

const SECRET = 's'.repeat(32);
const PROD = { NODE_ENV: 'production', RUSH_JWT_SECRET: SECRET, RUSH_CODE_KEY: SECRET, RUSH_MONGODB_URI: 'mongodb://db.invalid' };

describe('config', () => {
  it('fails fast in production when a secret or the database URI is missing', () => {
    for (const name of ['RUSH_JWT_SECRET', 'RUSH_CODE_KEY', 'RUSH_MONGODB_URI']) {
      assert.throws(() => loadConfig({ ...PROD, [name]: '' }), new RegExp(name));
    }
    assert.throws(() => loadConfig({ ...PROD, RUSH_JWT_SECRET: 'short' }), /at least 32/);
    assert.throws(() => loadConfig({ ...PROD, RUSH_DB_NAME: 'resume_db' }), /intake database/);
  });

  it('defaults to the rush_public database and port 5100 without dev origins in production', () => {
    const config = loadConfig({ ...PROD, RUSH_WEB_ORIGINS: 'https://rush.example.test/, https://preview.example.test' });
    assert.equal(config.dbName, 'rush_public');
    assert.equal(config.port, 5100);
    assert.deepEqual(config.webOrigins, ['https://rush.example.test', 'https://preview.example.test']);
    assert.equal(config.mailDailyCap, 400);
    assert.deepEqual(config.emailDomains, []);
  });

  it('reads optional limits and domains', () => {
    const config = loadConfig({ ...PROD, RUSH_DB_NAME: 'rush_test', RUSH_MAIL_DAILY_CAP: '25', RUSH_EMAIL_DOMAINS: 'Example.edu, other.edu', PORT: '8080' });
    assert.equal(config.dbName, 'rush_test');
    assert.equal(config.mailDailyCap, 25);
    assert.deepEqual(config.emailDomains, ['example.edu', 'other.edu']);
    assert.equal(config.port, 8080);
  });
});
