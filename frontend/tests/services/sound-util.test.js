// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { startRingtone } from '../../src/utils/soundUtil';

afterEach(() => vi.unstubAllGlobals());

test('the ringtone unlocks on the first gesture and is silenced by the returned function', () => {
  const contexts = [];
  const node = () => ({
    connect: vi.fn(), start: vi.fn(), stop: vi.fn(),
    frequency: { setValueAtTime: vi.fn() }, gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
  });
  vi.stubGlobal('AudioContext', class {
    state = 'suspended';
    currentTime = 0;
    resume = vi.fn(async () => {});
    close = vi.fn(async () => {});
    createOscillator = vi.fn(node);
    createGain = vi.fn(node);
    constructor() { contexts.push(this); }
  });

  const stop = startRingtone();
  const [context] = contexts;
  document.dispatchEvent(new Event('pointerdown'));
  expect(context.resume).toHaveBeenCalledTimes(2);
  const starts = context.createOscillator.mock.results.map(({ value }) => value.start.mock.calls[0][0]);
  expect(Math.max(...starts)).toBeGreaterThan(30);

  stop();
  expect(context.close).toHaveBeenCalledTimes(1);
  document.dispatchEvent(new Event('pointerdown'));
  expect(context.resume).toHaveBeenCalledTimes(2);
});

test('without Web Audio the ringtone does nothing', () => {
  vi.stubGlobal('AudioContext', undefined);
  expect(() => startRingtone()()).not.toThrow();
});
