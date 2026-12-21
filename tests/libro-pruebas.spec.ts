import { test, expect } from '@playwright/test';
import { spawnSync } from 'child_process';
import path from 'path';

// tests/test.epub es un binario en un repo público: tiene que poder rehacerse entero desde su
// script, para que nadie lo cambie por un libro con derechos sin que se note.
test('el libro de pruebas commiteado es el que genera su script', () => {
  const script = path.join(__dirname, '..', 'scripts', 'libro-pruebas.mjs');
  const run = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
  expect(run.stderr).toBe('');
  expect(run.status).toBe(0);
});
