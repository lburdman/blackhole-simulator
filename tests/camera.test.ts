import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vec3 } from 'gl-matrix';
import { Camera } from '../src/sim/camera';

type Handler = (e: any) => void;

// vec3 is a Float32Array, so positions are compared at single precision.
// Minimal event target: enough for Camera, with no real DOM or display.
function fakeTarget() {
    const handlers: Record<string, Handler[]> = {};
    return {
        addEventListener: (type: string, fn: Handler) => {
            (handlers[type] ??= []).push(fn);
        },
        fire: (type: string, event: any = {}) => (handlers[type] ?? []).forEach((fn) => fn(event)),
    };
}

let win: ReturnType<typeof fakeTarget>;
let element: ReturnType<typeof fakeTarget>;
let camera: Camera;

beforeEach(() => {
    win = fakeTarget();
    element = fakeTarget();
    vi.stubGlobal('window', win);
    camera = new Camera(element as unknown as HTMLElement);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('Camera', () => {
    it('starts on the +Z axis looking at the origin', () => {
        expect(camera.position[0]).toBeCloseTo(0, 6);
        expect(camera.position[1]).toBeCloseTo(0, 6);
        expect(camera.position[2]).toBeCloseTo(11, 6);
        expect(Array.from(camera.target)).toEqual([0, 0, 0]);
    });

    it('converts spherical coordinates to cartesian with y up', () => {
        camera.radius = 5;
        camera.theta = Math.PI / 2;
        camera.phi = Math.PI / 2;
        camera.updatePosition();
        expect(camera.position[0]).toBeCloseTo(5, 6);
        expect(camera.position[2]).toBeCloseTo(0, 6);

        camera.theta = 0;
        camera.updatePosition();
        expect(camera.position[1]).toBeCloseTo(5, 6);
    });

    it('orbits only while dragging and keeps the distance to the target', () => {
        win.fire('mousemove', { clientX: 500, clientY: 500 });
        expect(camera.phi).toBe(0);

        element.fire('mousedown', { clientX: 100, clientY: 100 });
        win.fire('mousemove', { clientX: 300, clientY: 140 });
        expect(camera.phi).toBeCloseTo(-1.0, 10);
        expect(camera.theta).toBeCloseTo(Math.PI / 2 - 0.2, 10);
        expect(vec3.length(camera.position)).toBeCloseTo(11, 5);

        win.fire('mouseup');
        win.fire('mousemove', { clientX: 900, clientY: 900 });
        expect(camera.phi).toBeCloseTo(-1.0, 10);
    });

    it('clamps the polar angle away from the poles', () => {
        element.fire('mousedown', { clientX: 0, clientY: 0 });
        win.fire('mousemove', { clientX: 0, clientY: 100000 });
        expect(camera.theta).toBeCloseTo(0.01, 10);
        win.fire('mousemove', { clientX: 0, clientY: -100000 });
        expect(camera.theta).toBeCloseTo(Math.PI - 0.01, 10);
    });

    it('zooms with the wheel within [1.5, 100]', () => {
        const wheel = (deltaY: number) => element.fire('wheel', { deltaY, preventDefault: () => {} });

        wheel(100);
        expect(camera.radius).toBeCloseTo(12.1, 10);
        for (let i = 0; i < 100; i++) wheel(500);
        expect(camera.radius).toBe(100);
        for (let i = 0; i < 100; i++) wheel(-500);
        expect(camera.radius).toBe(1.5);
        expect(vec3.length(camera.position)).toBeCloseTo(1.5, 5);
    });
});
