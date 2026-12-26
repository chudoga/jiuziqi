'use strict';

const DEFAULTS = {
  mode: 0, campaign: false, unlocked: 1, cleared: false,
  sound: true, soundVol: 100, music: true, musicVol: 35,
  vibrate: true, theme: 0, bottom: 1, marks: true, coords: true,
  fly: true, guided: false, quietHalf: 50, timeLimit: 0,
  face: false, bar: true, threatWarn: false
};

const memory = {};
const STORE_SCHEMA_VERSION = 2;

const store = {
  migrate() {
    let version = 0;
    try {
      version = Number(localStorage.getItem('jiuziqi.schemaVersion') || 0);
    } catch (error) {}

    if (version < 1) {
      for (const [key, value] of Object.entries(DEFAULTS)) {
        try {
          if (localStorage.getItem('jiuziqi.' + key) === null) {
            localStorage.setItem('jiuziqi.' + key, JSON.stringify(value));
          }
        } catch (error) {}
      }
    }

    try {
      localStorage.setItem('jiuziqi.schemaVersion', String(STORE_SCHEMA_VERSION));
    } catch (error) {}
  },

  has(key) {
    if (memory[key] !== undefined) return true;
    try {
      return localStorage.getItem('jiuziqi.' + key) !== null;
    } catch (error) {
      return false;
    }
  },

  get(key, fallback = DEFAULTS[key]) {
    let value = memory[key];
    if (value === undefined) {
      try {
        const raw = localStorage.getItem('jiuziqi.' + key);
        if (raw !== null) value = JSON.parse(raw);
      } catch (error) {
        value = undefined;
      }
    }
    return value === undefined ? fallback : value;
  },

  set(key, value) {
    memory[key] = value;
    try {
      localStorage.setItem('jiuziqi.' + key, JSON.stringify(value));
    } catch (error) {}
    try {
      window.JiuziqiPersistence?.put(key, value);
    } catch (error) {}
  }
};