import { describe, expect, it } from 'vitest';
import { CROUCH_EYE_Y, FIXED_DT, MIN_SMOKE_Y, STAND_EYE_Y } from '../../config/constants';
import { createInitialState, EMPTY_INPUT, step } from '../engine';

describe('Stratified Smoke Physics, Crouching & Wet Towel Protection', () => {
  it('ceiling smoke descends steadily over time and floors at MIN_SMOKE_Y above crouching eye height', () => {
    let s = createInitialState('hot_door_detour');
    const startY = s.smokeCeilingY;
    for (let i = 0; i < 60 * 45; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.smokeCeilingY).toBeLessThan(startY);
    expect(s.smokeCeilingY).toBeGreaterThanOrEqual(MIN_SMOKE_Y);
    expect(MIN_SMOKE_Y).toBeGreaterThan(CROUCH_EYE_Y + 0.2);
  });

  it('crouching smoothly lowers camera eyeY from 1.62m down to 0.78m', () => {
    let s = createInitialState('corridor_escape');
    expect(s.player.eyeY).toBeCloseTo(STAND_EYE_Y, 2);
    s = step(s, { ...EMPTY_INPUT, crouchTogglePressed: true }, FIXED_DT);
    for (let i = 0; i < 45; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.player.crouching).toBe(true);
    expect(s.player.eyeY).toBeCloseTo(CROUCH_EYE_Y, 2);
  });

  it('standing upright in dense corridor smoke drains oxygen dramatically faster than crouching', () => {
    let stand = createInitialState('hot_door_detour');
    stand.smokeCeilingY = 1.25;
    stand.player = { ...stand.player, x: 0, z: 0, crouching: false, eyeY: STAND_EYE_Y };

    let crouch = createInitialState('hot_door_detour');
    crouch.smokeCeilingY = 1.25;
    crouch.player = { ...crouch.player, x: 0, z: 0, crouching: true, eyeY: CROUCH_EYE_Y };

    for (let i = 0; i < 60 * 5; i++) {
      stand = step(stand, EMPTY_INPUT, FIXED_DT);
      crouch = step(crouch, EMPTY_INPUT, FIXED_DT);
    }

    expect(stand.player.inSmoke).toBe(true);
    expect(crouch.player.inSmoke).toBe(false);
    expect(crouch.player.oxygen).toBeGreaterThan(stand.player.oxygen + 30);
  });

  it('wet towel significantly reduces oxygen loss when exposed to corridor smoke', () => {
    let bare = createInitialState('hot_door_detour');
    bare.smokeCeilingY = 1.25;
    bare.player = { ...bare.player, x: 0, z: 0, hasWetTowel: false };

    let wet = createInitialState('hot_door_detour');
    wet.smokeCeilingY = 1.25;
    wet.player = { ...wet.player, x: 0, z: 0, hasWetTowel: true };

    for (let i = 0; i < 60 * 4; i++) {
      bare = step(bare, EMPTY_INPUT, FIXED_DT);
      wet = step(wet, EMPTY_INPUT, FIXED_DT);
    }

    expect(wet.player.oxygen).toBeGreaterThan(bare.player.oxygen + 14);
  });

  it('standing in dense smoke emits cough events to alert the player to crouch', () => {
    let s = createInitialState('hot_door_detour');
    s.smokeCeilingY = 1.2;
    s.player = { ...s.player, x: 0, z: 0, crouching: false, eyeY: STAND_EYE_Y };

    let coughed = false;
    for (let i = 0; i < 30; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'cough')) coughed = true;
    }
    expect(coughed).toBe(true);
  });

  it('oxygen dropping to 0 triggers asphyxia failure cleanly', () => {
    let s = createInitialState('hot_door_detour');
    s.smokeCeilingY = 1.15;
    s.player = { ...s.player, x: 0, z: 0, oxygen: 0.2 };
    for (let i = 0; i < 20; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.finished).toBe(true);
    expect(s.survived).toBe(false);
    expect(s.failReason).toContain('窒息');
  });

  it('opening balcony window and sealing door regenerates oxygen in Dorm 402', () => {
    let s = createInitialState('shelter_in_place');
    s.balconyWindowOpen = true;
    s.doors[0].sealedWithWetTowel = true;
    s.player = { ...s.player, x: 0, z: 8.6, oxygen: 60 };
    for (let i = 0; i < 60 * 3; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.player.oxygen).toBeGreaterThan(70);
  });
});
