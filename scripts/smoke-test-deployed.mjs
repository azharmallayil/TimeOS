#!/usr/bin/env node
/**
 * TimeOS Post-Deploy / Runtime Smoke Verification Script
 * Usage:
 *   API_URL=http://127.0.0.1:4000 ADMS_URL=http://127.0.0.1:4100 WEB_URL=http://127.0.0.1:3000 node scripts/smoke-test-deployed.mjs
 * Or pass only the endpoints you want to check (unset targets are skipped cleanly, failing if ALL targets are unset).
 */

const targets = {
  api: process.env.API_URL?.replace(/\/$/, ''),
  adms: process.env.ADMS_URL?.replace(/\/$/, ''),
  web: process.env.WEB_URL?.replace(/\/$/, ''),
};

async function fetchWithTimeout(url, init = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function run() {
  const configured = Object.entries(targets).filter(([, value]) => Boolean(value));
  if (configured.length === 0) {
    console.error('No target URLs configured. Set at least one of API_URL, ADMS_URL, or WEB_URL.');
    process.exit(1);
  }

  let failures = 0;

  if (targets.api) {
    try {
      const healthRes = await fetchWithTimeout(`${targets.api}/api/v1/health`);
      const healthBody = await healthRes.json();
      if (!healthRes.ok || healthBody.status !== 'ok') {
        throw new Error(`Unexpected /api/v1/health response (${healthRes.status})`);
      }

      // Security headers + fail-closed authentication check
      const headerNosniff = healthRes.headers.get('x-content-type-options');
      if (headerNosniff !== 'nosniff') {
        throw new Error(`Missing Helmet x-content-type-options header on API response`);
      }

      const unauthRes = await fetchWithTimeout(`${targets.api}/api/v1/organizations/current`);
      if (unauthRes.status !== 401 && unauthRes.status !== 403) {
        throw new Error(`Expected 401/403 on unauthenticated org query, got ${unauthRes.status}`);
      }

      console.log(`PASS api: ${targets.api} (health ok, security headers present, unauth rejected ${unauthRes.status})`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL api: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (targets.adms) {
    try {
      const gwHealth = await fetchWithTimeout(`${targets.adms}/health`);
      const gwBody = await gwHealth.json();
      if (!gwHealth.ok || gwBody.status !== 'ok' || gwBody.service !== 'adms-gateway') {
        throw new Error(`Unexpected ADMS /health payload (${gwHealth.status})`);
      }

      const unknownDeviceRes = await fetchWithTimeout(`${targets.adms}/iclock/cdata?SN=UNREGISTERED-SMOKE`);
      if (unknownDeviceRes.status < 400) {
        throw new Error(`Expected unregistered device probe rejection, got ${unknownDeviceRes.status}`);
      }

      console.log(`PASS adms-gateway: ${targets.adms} (health ok, unknown SN rejected ${unknownDeviceRes.status})`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL adms-gateway: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (targets.web) {
    try {
      const webRes = await fetchWithTimeout(targets.web);
      const html = await webRes.text();
      if (!webRes.ok || !html.toLowerCase().includes('<div id="root"')) {
        throw new Error(`Unexpected web shell response (${webRes.status})`);
      }
      console.log(`PASS web: ${targets.web} (HTTP ${webRes.status}, root shell rendered)`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL web: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    process.exit(1);
  }
}

run();
