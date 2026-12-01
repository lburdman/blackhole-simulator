import { afterEach, describe, expect, it, vi } from 'vitest';
import { vec3 } from 'gl-matrix';
import { Orbiter } from '../src/sim/orbiter';
import { SimulationParams } from '../src/sim/params';

// With Math.random() === 0.5 the reset is deterministic: angle = pi, speed factor = 1
// (exactly circular) and no inclination.
function circularOrbiter(params: SimulationParams): Orbiter {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const orbiter = new Orbiter();
    orbiter.reset(params);
    return orbiter;
}

function energy(o: Orbiter, mass: number): number {
    return 0.5 * vec3.squaredLength(o.velocity) - mass / vec3.length(o.position);
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('Orbiter.reset', () => {
    it('starts at the configured distance with the circular speed sqrt(M / r)', () => {
        const params = new SimulationParams();
        params.mass = 2.0;
        params.orbiterDist = 8.0;
        const o = circularOrbiter(params);

        expect(vec3.length(o.position)).toBeCloseTo(8.0, 5);
        expect(vec3.length(o.velocity)).toBeCloseTo(Math.sqrt(2.0 / 8.0), 5);
        // Velocity is tangential: perpendicular to the radius vector.
        expect(vec3.dot(o.position, o.velocity)).toBeCloseTo(0, 5);
    });

    it('keeps random starts within 0.8x-1.2x of circular speed and near the disk plane', () => {
        const params = new SimulationParams();
        const vCirc = Math.sqrt(params.mass / params.orbiterDist);
        const o = new Orbiter();
        for (let i = 0; i < 200; i++) {
            o.reset(params);
            const planar = Math.hypot(o.velocity[0], o.velocity[2]);
            expect(planar).toBeGreaterThanOrEqual(0.8 * vCirc - 1e-6);
            expect(planar).toBeLessThanOrEqual(1.2 * vCirc + 1e-6);
            expect(Math.hypot(o.position[0], o.position[2])).toBeCloseTo(params.orbiterDist, 5);
            expect(Math.abs(o.position[1])).toBeLessThanOrEqual(0.25 + 1e-6);
        }
    });

    it('mirrors the enableOrbiter flag', () => {
        const params = new SimulationParams();
        const o = new Orbiter();
        expect(o.active).toBe(false);
        params.enableOrbiter = true;
        o.reset(params);
        expect(o.active).toBe(true);
    });
});

describe('Orbiter.update', () => {
    it('does nothing while the orbiter is disabled', () => {
        const params = new SimulationParams();
        const o = circularOrbiter(params);
        const before = vec3.clone(o.position);

        o.update(0.1, params);

        expect(o.active).toBe(false);
        expect(Array.from(o.position)).toEqual(Array.from(before));
    });

    it('keeps a drag-free circular orbit at constant radius and energy', () => {
        const params = new SimulationParams();
        params.enableOrbiter = true;
        params.orbiterDrag = 0;
        const o = circularOrbiter(params);
        const r0 = params.orbiterDist;
        const e0 = energy(o, params.mass);
        const period = 2 * Math.PI * Math.sqrt(r0 ** 3 / params.mass);
        const dt = 0.01;

        let minR = Infinity;
        let maxR = -Infinity;
        for (let t = 0; t < period; t += dt) {
            o.update(dt, params);
            const r = vec3.length(o.position);
            minR = Math.min(minR, r);
            maxR = Math.max(maxR, r);
        }

        expect(minR).toBeGreaterThan(r0 * 0.99);
        expect(maxR).toBeLessThan(r0 * 1.01);
        expect(energy(o, params.mass)).toBeCloseTo(e0, 4);
        // Circular orbit energy is -M / 2r.
        expect(e0).toBeCloseTo(-params.mass / (2 * r0), 6);
        expect(o.position[1]).toBeCloseTo(0, 10);
    });

    it('loses orbital energy and spirals inward when drag is on', () => {
        const params = new SimulationParams();
        params.enableOrbiter = true;
        params.orbiterDrag = 0.5;
        const o = circularOrbiter(params);
        const e0 = energy(o, params.mass);

        for (let i = 0; i < 5000; i++) o.update(0.01, params);

        expect(energy(o, params.mass)).toBeLessThan(e0);
        expect(vec3.length(o.position)).toBeLessThan(params.orbiterDist);
    });

    it('respawns at the initial distance once inside the event horizon (r < 2M)', () => {
        const params = new SimulationParams();
        params.enableOrbiter = true;
        const o = circularOrbiter(params);
        vec3.set(o.position, 1.9 * params.mass, 0, 0);

        o.update(0.01, params);

        expect(vec3.length(o.position)).toBeCloseTo(params.orbiterDist, 5);
    });
});
